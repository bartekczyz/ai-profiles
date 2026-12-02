//! Installing the Claude updates a Dock-icon profile finds but can't install
//! itself.
//!
//! A wrapper is a re-signed clone with its own bundle id, so Squirrel inside it
//! always fails ("Could not locate update bundle for app.ai-profiles…"). The
//! stock app can install, but Claude rolls updates out by device id (kept in
//! each data dir's `ant-did`) and is often not offered the update yet. So the
//! stock app is run once with the profile's device id (see [`run`]), and the
//! wrappers are then rebuilt from the new stock version.

pub mod run;
pub mod signal;

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::PathBuf;
use std::process::Command;
use std::sync::{Mutex, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;

use crate::app_kind::AppKind;
use crate::error::{AppError, AppResult};
use crate::launch::{process_list, running_wrapper};
use crate::launchers::{gui, plist, wrapper};
use crate::paths::{app_data_dir, gui_launcher_path, profile_dir, resolve_gui_app, ResolvedGuiApp};
use crate::profiles::{self, Profile};
use run::Outcome;
use signal::Signal;

const POLL_INTERVAL: Duration = Duration::from_secs(5 * 60);
const QUIT_TIMEOUT: Duration = Duration::from_secs(15);

/// What the UI shows.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum State {
    Idle,
    /// An update is pending, but the stock app runs.
    Waiting,
    Running,
    /// The stock app is newer than these profiles' wrappers: reopening them
    /// rebuilds them.
    Done,
    Failed,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VendorUpdateStatus {
    pub state: State,
    /// The stock version, for `Done`.
    pub version: Option<String>,
    /// The profiles the state is about.
    pub profile_ids: Vec<String>,
}

static STATUS: Mutex<VendorUpdateStatus> = Mutex::new(VendorUpdateStatus {
    state: State::Idle,
    version: None,
    profile_ids: Vec::new(),
});

/// Held for a whole check-and-run, so the poller and the button never overlap.
static CHECKING: Mutex<()> = Mutex::new(());

pub fn status() -> VendorUpdateStatus {
    STATUS
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .clone()
}

fn set(state: State, version: Option<String>, profile_ids: Vec<String>) {
    *STATUS.lock().unwrap_or_else(PoisonError::into_inner) = VendorUpdateStatus {
        state,
        version,
        profile_ids,
    };
}

/// Check now and every [`POLL_INTERVAL`] while the app runs.
pub fn start_poller() {
    thread::spawn(|| loop {
        if let Err(err) = check_and_run() {
            eprintln!("ai-profiles: Claude update check failed: {err}");
        }
        thread::sleep(POLL_INTERVAL);
    });
}

/// The Install button: quit the stock app's instances, then run.
pub fn install_now() -> AppResult<()> {
    quit_stock(&stock_app()?)?;
    check_and_run()
}

/// The Dock-icon Claude profiles a run can serve.
fn candidates(all: &[Profile]) -> Vec<&Profile> {
    all.iter()
        .filter(|profile| {
            profile.app == AppKind::Claude && profile.surfaces.gui && profile.distinct_dock_icon
        })
        .collect()
}

/// What each candidate needs, given the stock app's version.
#[derive(Debug, Default, PartialEq, Eq)]
struct Survey {
    /// Built from the current stock version, with an update found since.
    pending: Vec<(String, Signal)>,
    /// Built from another stock version: reopening rebuilds them.
    behind: Vec<String>,
}

fn survey(candidates: &[&Profile], stock_version: Option<&str>, attempts: &Attempts) -> Survey {
    let Some(home) = dirs::home_dir() else {
        return Survey::default();
    };
    let mut found = Survey::default();
    for profile in candidates {
        let wrapper_path = gui_launcher_path(&profile.name, profile.app.spec());
        if !wrapper_path.exists() {
            continue;
        }
        if stock_version.is_some()
            && wrapper::built_from_version(&wrapper_path).as_deref() != stock_version
        {
            found.behind.push(profile.id.clone());
            continue;
        }
        let shipit = signal::shipit_dir(&home, &plist::bundle_identifier(profile));
        if let Some(signal) = signal::read_signal(&shipit, &wrapper_path) {
            if signal::is_pending(signal, attempts.get(&profile.id)) {
                found.pending.push((profile.id.clone(), signal));
            }
        }
    }
    found
}

fn check_and_run() -> AppResult<()> {
    let _checking = CHECKING.lock().unwrap_or_else(PoisonError::into_inner);
    let stock = stock_app()?;
    let all = profiles::load()?;
    let candidates = candidates(&all);
    let mut attempts = Attempts::load();
    let stock_version = wrapper::bundle_version(&stock.bundle_path);
    let found = survey(&candidates, stock_version.as_deref(), &attempts);

    let Some((picked_id, picked_signal)) = signal::pick(&found.pending).cloned() else {
        report_behind(found.behind, stock_version);
        return Ok(());
    };
    let pending_ids: Vec<String> = found.pending.iter().map(|(id, _)| id.clone()).collect();

    if !signal::stock_pids(&process_list()?, &stock_executable(&stock)).is_empty() {
        set(State::Waiting, None, pending_ids);
        return Ok(());
    }

    set(State::Running, None, pending_ids.clone());
    let outcome = run::run(&stock, &profile_dir(&picked_id)?.join("gui-data/ant-did"));
    attempts.record(&picked_id, picked_signal.touched_ms);

    match outcome {
        Ok(Outcome::Installed { version }) => {
            rebuild_closed_wrappers(&stock, &candidates);
            let after = survey(&candidates, Some(&version), &attempts);
            report_behind(after.behind, Some(version));
        }
        Ok(Outcome::NoUpdateOffered | Outcome::InstallFailed) => {
            set(State::Failed, None, pending_ids);
        }
        Err(err) => {
            eprintln!("ai-profiles: Claude update run failed: {err}");
            set(State::Failed, None, pending_ids);
        }
    }
    Ok(())
}

/// With nothing to run: say which profiles a reopen would bring up to the
/// stock version. A failure stays shown until there is something new to say,
/// since it says the next update gets another try.
fn report_behind(behind: Vec<String>, stock_version: Option<String>) {
    if !behind.is_empty() {
        set(State::Done, stock_version, behind);
    } else if status().state != State::Failed {
        set(State::Idle, None, Vec::new());
    }
}

/// Rebuild the wrappers of closed profiles that fell behind the stock app.
/// Open ones rebuild on their next launch, through the shim.
fn rebuild_closed_wrappers(stock: &ResolvedGuiApp, candidates: &[&Profile]) {
    let version = env!("CARGO_PKG_VERSION");
    for profile in candidates {
        let wrapper_path = gui_launcher_path(&profile.name, profile.app.spec());
        let stale = wrapper::state(Some(&stock.bundle_path), &wrapper_path, version)
            == wrapper::WrapperState::Stale;
        if stale && matches!(running_wrapper(profile), Ok(None)) {
            if let Err(err) = gui::generate(profile, version) {
                eprintln!(
                    "ai-profiles: left the launcher of profile {}: {err}",
                    profile.id
                );
            }
        }
    }
}

fn stock_app() -> AppResult<ResolvedGuiApp> {
    resolve_gui_app(AppKind::Claude.spec())
        .ok_or_else(|| AppError::Validation("Claude isn't installed".into()))
}

fn stock_executable(stock: &ResolvedGuiApp) -> PathBuf {
    stock
        .bundle_path
        .join("Contents/MacOS")
        .join(stock.macos_exec)
}

/// SIGTERM every stock-app main process and wait for them to be gone.
fn quit_stock(stock: &ResolvedGuiApp) -> AppResult<()> {
    let executable = stock_executable(stock);
    quit_all("Claude", || {
        Ok(signal::stock_pids(&process_list()?, &executable))
    })
}

/// Quit `profile`'s running wrapper, if any, so its next launch rebuilds it
/// from the stock version. Then the status stops naming it.
pub fn quit_profile_for_update(profile: &Profile) -> AppResult<()> {
    quit_all(&profile.name, || {
        Ok(running_wrapper(profile)?.into_iter().collect())
    })?;
    forget(&profile.id);
    Ok(())
}

/// Drop `profile_id` from a `Done` status, which goes `Idle` once it names no
/// profile.
fn forget(profile_id: &str) {
    let current = status();
    if current.state != State::Done {
        return;
    }
    let rest: Vec<String> = current
        .profile_ids
        .into_iter()
        .filter(|id| id != profile_id)
        .collect();
    if rest.is_empty() {
        set(State::Idle, None, Vec::new());
    } else {
        set(State::Done, current.version, rest);
    }
}

/// SIGTERM every process `pids` lists, which quits an app as its Quit menu item
/// does, and wait up to [`QUIT_TIMEOUT`] for them to be gone. `label` names
/// the app in the error when one won't quit.
fn quit_all(label: &str, pids: impl Fn() -> AppResult<Vec<i32>>) -> AppResult<()> {
    let deadline = Instant::now() + QUIT_TIMEOUT;
    let mut asked = HashSet::new();
    loop {
        let pids = pids()?;
        if pids.is_empty() {
            return Ok(());
        }
        for pid in pids {
            if asked.insert(pid) {
                Command::new("kill")
                    .args(["-TERM", &pid.to_string()])
                    .status()?;
            }
        }
        if Instant::now() >= deadline {
            return Err(AppError::Validation(format!("{label} didn't quit")));
        }
        thread::sleep(Duration::from_millis(250));
    }
}

/// Signals already tried, by profile id, so a run isn't repeated for the same
/// failure, nor after a restart.
struct Attempts(HashMap<String, u64>);

impl Attempts {
    fn path() -> Option<PathBuf> {
        app_data_dir()
            .ok()
            .map(|dir| dir.join("vendor-update-attempts.json"))
    }

    fn load() -> Self {
        let map = Self::path()
            .and_then(|path| fs::read(path).ok())
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default();
        Self(map)
    }

    fn get(&self, profile_id: &str) -> Option<u64> {
        self.0.get(profile_id).copied()
    }

    fn record(&mut self, profile_id: &str, touched_ms: u64) {
        self.0.insert(profile_id.to_owned(), touched_ms);
        if let (Some(path), Ok(bytes)) = (Self::path(), serde_json::to_vec(&self.0)) {
            let _ = fs::write(path, bytes);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::profiles::Surfaces;

    fn fixture(id: &str) -> Profile {
        Profile {
            id: id.into(),
            app: AppKind::Claude,
            name: format!("VendorUpdateTest {id}"),
            slug: format!("vendorupdatetest-{id}"),
            color: "#7C3AED".into(),
            created_at: "2026-12-02T12:00:00Z".into(),
            surfaces: Surfaces {
                gui: true,
                cli: false,
            },
            distinct_dock_icon: true,
            last_used_at: None,
        }
    }

    #[test]
    fn only_dock_icon_claude_profiles_with_the_desktop_app_are_candidates() {
        let profiles = vec![
            fixture("dock"),
            Profile {
                distinct_dock_icon: false,
                ..fixture("script")
            },
            Profile {
                app: AppKind::Codex,
                ..fixture("codex")
            },
            Profile {
                surfaces: Surfaces {
                    gui: false,
                    cli: true,
                },
                ..fixture("cli")
            },
        ];
        let ids: Vec<&str> = candidates(&profiles)
            .iter()
            .map(|profile| profile.id.as_str())
            .collect();
        assert_eq!(ids, vec!["dock"]);
    }

    #[test]
    fn a_profile_without_a_wrapper_on_disk_is_neither_pending_nor_behind() {
        let profile = fixture("missing");
        let found = survey(&[&profile], Some("1.0"), &Attempts(HashMap::new()));
        assert_eq!(found, Survey::default());
    }

    #[test]
    fn attempts_survive_a_reload() {
        let _guard = crate::test_support::APP_DIR_TEST_LOCK.lock().unwrap();
        crate::paths::ensure_app_dir().unwrap();

        Attempts::load().record("p", 42);

        assert_eq!(Attempts::load().get("p"), Some(42));
    }

    #[test]
    fn a_reopened_profile_leaves_the_done_status_which_goes_idle_once_empty() {
        set(
            State::Done,
            Some("18.1".into()),
            vec!["a".into(), "b".into()],
        );

        forget("a");
        assert_eq!(status().profile_ids, vec!["b".to_owned()]);
        assert_eq!(status().state, State::Done);

        forget("b");
        assert_eq!(status().state, State::Idle);

        set(State::Failed, None, vec!["c".into()]);
        forget("c");
        assert_eq!(
            status().state,
            State::Failed,
            "only Done is about reopening"
        );
        set(State::Idle, None, Vec::new());
    }

    #[test]
    fn the_status_serialises_as_the_frontend_reads_it() {
        let json = serde_json::to_value(VendorUpdateStatus {
            state: State::Done,
            version: Some("18.1".into()),
            profile_ids: vec!["p".into()],
        })
        .unwrap();
        assert_eq!(
            json,
            serde_json::json!({ "state": "done", "version": "18.1", "profileIds": ["p"] })
        );
    }
}
