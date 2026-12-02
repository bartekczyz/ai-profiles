//! One run of the stock app on a throwaway data dir carrying a profile's
//! device id, so Claude's own updater is offered the update that profile was,
//! downloads it, and installs it into the stock bundle when the app quits.

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::thread;
use std::time::{Duration, Instant, SystemTime};

use crate::error::{AppError, AppResult};
use crate::launch::{find_running_pid, open_command, process_list};
use crate::launchers::wrapper;
use crate::paths::ResolvedGuiApp;
use crate::vendor_update::signal;

/// Bundle id of the stock app, whose Squirrel cache is where it stages.
const STOCK_BUNDLE_ID: &str = "com.anthropic.claudefordesktop";
const POLL: Duration = Duration::from_secs(2);
const STAGE_TIMEOUT: Duration = Duration::from_secs(150);
const EXIT_TIMEOUT: Duration = Duration::from_secs(20);
const INSTALL_TIMEOUT: Duration = Duration::from_secs(90);

/// How a run ended.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Outcome {
    /// The stock app is now at `version`.
    Installed { version: String },
    /// Nothing was staged in time: the server offered no update to this device id.
    NoUpdateOffered,
    /// An update was staged but the stock version didn't change.
    InstallFailed,
}

/// The temp data dir, removed however the run ends.
struct TempDataDir(PathBuf);

impl Drop for TempDataDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

/// Run the stock app at `stock` once with the device id in `device_id_file`
/// (a profile's `gui-data/ant-did`). The caller makes sure no other instance
/// of the stock app runs.
pub fn run(stock: &ResolvedGuiApp, device_id_file: &Path) -> AppResult<Outcome> {
    let home = dirs::home_dir().ok_or_else(|| AppError::NotFound("no home directory".into()))?;
    let shipit = signal::shipit_dir(&home, STOCK_BUNDLE_ID);
    let version_before = wrapper::bundle_version(&stock.bundle_path);
    let started_ms = now_ms();

    let data_dir = TempDataDir(std::env::temp_dir().join(format!("{}{started_ms}", temp_prefix())));
    fs::create_dir_all(&data_dir.0)?;
    fs::copy(device_id_file, data_dir.0.join("ant-did"))?;
    let data_dir_text = data_dir.0.to_string_lossy().into_owned();

    let status = open_command()
        .args(["-g", "-j", "-n", "-a"])
        .arg(&stock.bundle_path)
        .arg("--args")
        .arg(format!("--user-data-dir={data_dir_text}"))
        .status()?;
    if !status.success() {
        return Err(AppError::Validation(format!("`open` exited with {status}")));
    }

    let was_staged = wait_until(STAGE_TIMEOUT, || {
        signal::staged(
            signal::mtime_ms(&shipit.join("ShipItState.plist")),
            started_ms,
            signal::update_dir_present(&shipit),
        )
    });
    quit_instance(&data_dir_text, stock.macos_exec)?;
    if !was_staged {
        return Ok(Outcome::NoUpdateOffered);
    }

    let mut version_now = None;
    let moved = wait_until(INSTALL_TIMEOUT, || {
        version_now = wrapper::bundle_version(&stock.bundle_path);
        signal::installed(version_before.as_deref(), version_now.as_deref())
    });
    Ok(match (moved, version_now) {
        (true, Some(version)) => Outcome::Installed { version },
        _ => Outcome::InstallFailed,
    })
}

/// Start of every temp data dir this process makes.
fn temp_prefix() -> String {
    format!("ai-profiles-vendor-update-{}-", std::process::id())
}

/// SIGTERM the instance on `data_dir`, which quits it as the Quit menu item
/// does (and lets Squirrel install). SIGKILL if it outlives [`EXIT_TIMEOUT`].
fn quit_instance(data_dir: &str, macos_exec: &str) -> AppResult<()> {
    let pid = || {
        process_list()
            .ok()
            .and_then(|ps| find_running_pid(&ps, data_dir, macos_exec))
    };
    let Some(target) = pid() else {
        return Ok(());
    };
    signal_pid("-TERM", target)?;
    if wait_until(EXIT_TIMEOUT, || pid().is_none()) {
        return Ok(());
    }
    signal_pid("-KILL", target)
}

fn signal_pid(signal_name: &str, pid: i32) -> AppResult<()> {
    Command::new("kill")
        .args([signal_name, &pid.to_string()])
        .status()?;
    Ok(())
}

/// Poll `done` every [`POLL`] until it holds or `timeout` passes.
fn wait_until(timeout: Duration, mut done: impl FnMut() -> bool) -> bool {
    let deadline = Instant::now() + timeout;
    loop {
        if done() {
            return true;
        }
        if Instant::now() >= deadline {
            return false;
        }
        thread::sleep(POLL);
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .map(|elapsed| u64::try_from(elapsed.as_millis()).unwrap_or(u64::MAX))
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn leftovers() -> usize {
        fs::read_dir(std::env::temp_dir())
            .unwrap()
            .flatten()
            .filter(|entry| {
                entry
                    .file_name()
                    .to_string_lossy()
                    .starts_with(&temp_prefix())
            })
            .count()
    }

    #[test]
    fn a_missing_device_id_fails_and_leaves_no_temp_dir() {
        let stock = ResolvedGuiApp {
            bundle_path: PathBuf::from("/nonexistent/Claude.app"),
            macos_exec: "Claude",
        };
        let before = leftovers();

        let result = run(&stock, Path::new("/nonexistent/ant-did"));

        assert!(result.is_err());
        assert_eq!(leftovers(), before);
    }

    /// Opt-in: drives the real stock Claude. Quit every Claude instance first.
    /// Needs the id of a profile whose wrapper's updater has found an update,
    /// in AI_PROFILES_E2E_DEVICE_PROFILE.
    #[test]
    fn the_real_stock_app_installs_or_is_offered_nothing() {
        if std::env::var("AI_PROFILES_E2E").is_err() {
            eprintln!("skipping; set AI_PROFILES_E2E=1 to run");
            return;
        }
        let profile_id = std::env::var("AI_PROFILES_E2E_DEVICE_PROFILE").expect("profile id");
        let stock =
            crate::paths::resolve_gui_app(&crate::app_kind::CLAUDE).expect("Claude installed");
        let device = dirs::data_dir()
            .unwrap()
            .join("ai-profiles/profiles")
            .join(profile_id)
            .join("gui-data/ant-did");

        let outcome = run(&stock, &device).unwrap();

        eprintln!("{outcome:?}");
        assert_ne!(outcome, Outcome::InstallFailed);
        assert_eq!(leftovers(), 0);
    }
}
