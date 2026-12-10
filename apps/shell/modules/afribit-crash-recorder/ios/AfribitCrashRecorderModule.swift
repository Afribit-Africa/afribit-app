import ExpoModulesCore

/// Keeps the last uncaught Objective-C exception in a file inside the app.
///
/// An iPhone crash report only shows where React Native re-raised a native module's exception,
/// not which module raised it or why, and the reason itself is only in the device console, which
/// needs a Mac. React Native puts the module and method in the reason
/// ("Module.method raised an exception: ...") and keeps the original exception in userInfo, so
/// recording both is enough to find the cause. The file never leaves the phone unless the person
/// shares it from Profile.
enum CrashRecord {
  static let fileName = "afribit-last-crash.txt"

  static var url: URL? {
    guard let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first else {
      return nil
    }
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    return dir.appendingPathComponent(fileName)
  }

  static func write(_ exception: NSException) {
    var lines = [
      "time: \(ISO8601DateFormatter().string(from: Date()))",
      "name: \(exception.name.rawValue)",
      "reason: \(exception.reason ?? "")",
    ]
    if let original = exception.userInfo?["RCTTurboModuleOriginalException"] as? NSException {
      lines.append("original: \(original.name.rawValue): \(original.reason ?? "")")
      lines.append("original stack:")
      lines.append(contentsOf: original.callStackSymbols)
    }
    lines.append("stack:")
    lines.append(contentsOf: exception.callStackSymbols)
    guard let url else { return }
    try? lines.joined(separator: "\n").write(to: url, atomically: true, encoding: .utf8)
  }
}

nonisolated(unsafe) private var previousExceptionHandler: (@convention(c) (NSException) -> Void)?

/// Installed before any other app code runs, so a crash at any point in the session is kept.
/// Any handler that was already installed still runs afterwards.
public class AfribitCrashRecorderAppDelegate: ExpoAppDelegateSubscriber {
  public func subscriberDidRegister() {
    previousExceptionHandler = NSGetUncaughtExceptionHandler()
    NSSetUncaughtExceptionHandler { exception in
      CrashRecord.write(exception)
      previousExceptionHandler?(exception)
    }
  }
}

public class AfribitCrashRecorderModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AfribitCrashRecorder")

    Function("lastCrash") { () -> String? in
      guard let url = CrashRecord.url else { return nil }
      return try? String(contentsOf: url, encoding: .utf8)
    }

    Function("clearLastCrash") { () -> Bool in
      guard let url = CrashRecord.url else { return false }
      return (try? FileManager.default.removeItem(at: url)) != nil
    }
  }
}
