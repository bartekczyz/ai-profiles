//! What a Dock-icon profile's failed updater leaves behind, and the pure
//! decisions made from it. Everything read here is Claude's or Squirrel's own
//! undocumented state: an unreadable file is "nothing to do", never an error.

use std::fs;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

/// When a wrapper's updater last failed, and when the wrapper was built.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Signal {
    /// Mtime of `~/Library/Caches/<wrapper id>.ShipIt`, bumped by every
    /// failed attempt (Squirrel creates and removes `update.XXXX` in it).
    pub touched_ms: u64,
    /// Mtime of the wrapper's `Contents/Info.plist`, rewritten on every build.
    pub built_ms: u64,
}

/// Whether `signal` says the wrapper found an update since it was built that
/// hasn't been tried yet.
pub fn is_pending(signal: Signal, last_attempted_ms: Option<u64>) -> bool {
    signal.touched_ms > signal.built_ms && last_attempted_ms != Some(signal.touched_ms)
}

/// The pending profile whose updater failed most recently: its device id is
/// the one the update server most recently offered an update to.
pub fn pick(pending: &[(String, Signal)]) -> Option<&(String, Signal)> {
    pending.iter().max_by_key(|(_, signal)| signal.touched_ms)
}

/// Squirrel's cache dir for the app with `bundle_id`.
pub fn shipit_dir(home: &Path, bundle_id: &str) -> PathBuf {
    home.join("Library/Caches")
        .join(format!("{bundle_id}.ShipIt"))
}

/// The [`Signal`] of the wrapper at `wrapper`, whose cache dir is `shipit`.
pub fn read_signal(shipit: &Path, wrapper: &Path) -> Option<Signal> {
    Some(Signal {
        touched_ms: mtime_ms(shipit)?,
        built_ms: mtime_ms(&wrapper.join("Contents/Info.plist"))?,
    })
}

/// `path`'s mtime in Unix milliseconds.
pub fn mtime_ms(path: &Path) -> Option<u64> {
    let modified = fs::metadata(path).ok()?.modified().ok()?;
    let since_epoch = modified.duration_since(SystemTime::UNIX_EPOCH).ok()?;
    u64::try_from(since_epoch.as_millis()).ok()
}

/// PIDs of main processes started from `executable` (the stock app's
/// `Contents/MacOS/<exec>`), whatever data dir they use, or none. Helpers live
/// under `Contents/Frameworks` and wrappers under their own bundle, so neither
/// matches.
pub fn stock_pids(ps_output: &str, executable: &Path) -> Vec<i32> {
    let executable = executable.to_string_lossy();
    ps_output
        .lines()
        .filter_map(|line| {
            let (pid, command) = line.trim_start().split_once(char::is_whitespace)?;
            let rest = command.trim().strip_prefix(executable.as_ref())?;
            if rest.is_empty() || rest.starts_with(' ') {
                pid.parse().ok()
            } else {
                None
            }
        })
        .collect()
}

/// Whether the stock app has staged a downloaded update since `started_ms`:
/// Squirrel rewrites `ShipItState.plist` and unpacks into an `update.*` dir.
pub fn staged(state_mtime_ms: Option<u64>, started_ms: u64, update_dir_present: bool) -> bool {
    state_mtime_ms.is_some_and(|mtime| mtime >= started_ms) && update_dir_present
}

/// Whether the stock app's version moved from `before`.
pub fn installed(before: Option<&str>, now: Option<&str>) -> bool {
    now.is_some() && now != before
}

/// Whether `shipit` holds an unpacked `update.*` dir.
pub fn update_dir_present(shipit: &Path) -> bool {
    fs::read_dir(shipit).is_ok_and(|entries| {
        entries.flatten().any(|entry| {
            entry.file_name().to_string_lossy().starts_with("update.") && entry.path().is_dir()
        })
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs::File;
    use std::time::Duration;

    fn signal(touched_ms: u64, built_ms: u64) -> Signal {
        Signal {
            touched_ms,
            built_ms,
        }
    }

    #[test]
    fn a_failure_after_the_build_is_pending_once() {
        assert!(is_pending(signal(200, 100), None));
        assert!(!is_pending(signal(200, 100), Some(200)), "already tried");
        assert!(is_pending(signal(300, 100), Some(200)), "a later failure");
        assert!(!is_pending(signal(100, 200), None), "built since");
        assert!(!is_pending(signal(100, 100), None));
    }

    #[test]
    fn the_most_recent_failure_is_picked() {
        let pending = vec![
            ("a".to_owned(), signal(5, 1)),
            ("b".to_owned(), signal(9, 1)),
        ];
        assert_eq!(pick(&pending).map(|(id, _)| id.as_str()), Some("b"));
        assert!(pick(&[]).is_none());
    }

    #[test]
    fn only_main_processes_of_the_stock_executable_count() {
        let exe = Path::new("/Applications/Claude.app/Contents/MacOS/Claude");
        let ps = "  997 /Applications/Claude.app/Contents/MacOS/Claude\n  \
                  998 /Applications/Claude.app/Contents/MacOS/Claude --user-data-dir=/x\n  \
                  999 /Applications/Claude.app/Contents/Frameworks/Claude Helper.app/Contents/MacOS/Claude Helper --type=gpu\n \
                  1000 /Applications/Claude (work).app/Contents/MacOS/Claude.bin --user-data-dir=/y\n \
                  1001 /Applications/Claude.app/Contents/MacOS/ClaudeOther\n";
        assert_eq!(stock_pids(ps, exe), vec![997, 998]);
    }

    #[test]
    fn staged_needs_a_fresh_state_file_and_an_update_dir() {
        assert!(staged(Some(10), 10, true));
        assert!(!staged(Some(9), 10, true), "state from an earlier run");
        assert!(!staged(Some(10), 10, false));
        assert!(!staged(None, 10, true));
    }

    #[test]
    fn installed_means_a_new_readable_version() {
        assert!(installed(Some("6.1"), Some("18.2")));
        assert!(!installed(Some("6.1"), Some("6.1")));
        assert!(!installed(Some("6.1"), None));
    }

    #[test]
    fn the_signal_is_read_from_both_mtimes() {
        let dir = tempfile::tempdir().unwrap();
        let wrapper = dir.path().join("W.app");
        fs::create_dir_all(wrapper.join("Contents")).unwrap();
        let plist = wrapper.join("Contents/Info.plist");
        File::create(&plist).unwrap();
        let shipit = dir.path().join("id.ShipIt");
        fs::create_dir(&shipit).unwrap();
        let built = SystemTime::UNIX_EPOCH + Duration::from_secs(1_000);
        File::options()
            .write(true)
            .open(&plist)
            .unwrap()
            .set_modified(built)
            .unwrap();

        let read = read_signal(&shipit, &wrapper).unwrap();

        assert_eq!(read.built_ms, 1_000_000);
        assert!(read.touched_ms > read.built_ms);
        assert!(read_signal(&dir.path().join("missing.ShipIt"), &wrapper).is_none());
    }

    #[test]
    fn an_update_dir_is_found_by_its_prefix() {
        let dir = tempfile::tempdir().unwrap();
        assert!(!update_dir_present(dir.path()));
        fs::create_dir(dir.path().join("update.aLyaoen")).unwrap();
        assert!(update_dir_present(dir.path()));
    }
}
