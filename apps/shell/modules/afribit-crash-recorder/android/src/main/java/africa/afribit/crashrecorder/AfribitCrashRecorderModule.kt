package africa.afribit.crashrecorder

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/**
 * Keeps the last uncaught exception in a file inside the app, so a person can send it from
 * Profile without a computer. The file never leaves the phone otherwise. Any handler that was
 * already installed still runs afterwards.
 */
class AfribitCrashRecorderModule : Module() {
  private val file: File?
    get() = appContext.reactContext?.filesDir?.let { File(it, FILE_NAME) }

  override fun definition() = ModuleDefinition {
    Name("AfribitCrashRecorder")

    OnCreate { install(file) }

    Function("lastCrash") {
      file?.takeIf { it.exists() }?.readText()
    }

    Function("clearLastCrash") {
      file?.delete() ?: false
    }
  }

  companion object {
    private const val FILE_NAME = "afribit-last-crash.txt"

    @Volatile
    private var installed = false

    @Synchronized
    private fun install(target: File?) {
      if (installed || target == null) return
      installed = true
      val previous = Thread.getDefaultUncaughtExceptionHandler()
      Thread.setDefaultUncaughtExceptionHandler { thread, error ->
        runCatching {
          val time = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US)
            .apply { timeZone = TimeZone.getTimeZone("UTC") }
            .format(Date())
          target.writeText("time: $time\nthread: ${thread.name}\n${error.stackTraceToString()}")
        }
        previous?.uncaughtException(thread, error)
      }
    }
  }
}
