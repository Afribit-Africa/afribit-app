package africa.afribit.network

import android.content.Intent
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.ByteArrayOutputStream
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.Inet4Address
import java.net.InetSocketAddress
import java.net.URL
import java.security.SecureRandom
import javax.net.ssl.HttpsURLConnection

/**
 * Mesh probes bound to the Wi-Fi network (SH-11, S-14).
 *
 * Android sends traffic over mobile data when the Wi-Fi has no validated internet, which is
 * exactly the mesh-with-no-uplink case. The beacon must come from the gateway on the Wi-Fi,
 * so the request is opened on the Wi-Fi Network object itself instead of the default route.
 * HTTPS only, no redirects, no caches, and a hard size cap.
 */
class AfribitNetworkModule : Module() {
  private fun connectivity(): ConnectivityManager? =
    appContext.reactContext?.getSystemService(ConnectivityManager::class.java)

  @Suppress("DEPRECATION")
  private fun wifiNetwork(cm: ConnectivityManager): Network? =
    cm.allNetworks.firstOrNull { n ->
      cm.getNetworkCapabilities(n)?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true
    }

  /**
   * One plain DNS A query, sent on the Wi-Fi network straight to its own DNS server. This
   * is what the router answers, even when Android's Private DNS or a VPN sends the phone's
   * normal lookups elsewhere. Only the A records for [host] are returned; anything
   * malformed gives an empty list.
   */
  private fun wifiDnsA(wifi: Network, server: Inet4Address, host: String, timeoutMs: Int): List<String> {
    val labels = host.trimEnd('.').split('.')
    if (labels.isEmpty() || labels.any { it.isEmpty() || it.length > 63 || !it.all { c -> c.isLetterOrDigit() || c == '-' } }) return emptyList()
    val id = SecureRandom().nextInt(0x10000)
    val q = ByteArrayOutputStream()
    q.write(byteArrayOf((id shr 8).toByte(), id.toByte(), 0x01, 0x00, 0, 1, 0, 0, 0, 0, 0, 0))
    for (l in labels) { q.write(l.length); q.write(l.lowercase().toByteArray(Charsets.US_ASCII)) }
    q.write(byteArrayOf(0, 0, 1, 0, 1))
    val query = q.toByteArray()
    DatagramSocket().use { sock ->
      wifi.bindSocket(sock)
      sock.soTimeout = timeoutMs
      sock.send(DatagramPacket(query, query.size, InetSocketAddress(server, 53)))
      val buf = ByteArray(1500)
      val resp = DatagramPacket(buf, buf.size)
      sock.receive(resp)
      val n = resp.length
      fun u16(i: Int) = ((buf[i].toInt() and 0xff) shl 8) or (buf[i + 1].toInt() and 0xff)
      if (n < 12 || u16(0) != id || (buf[2].toInt() and 0x80) == 0 || (buf[3].toInt() and 0x0f) != 0) return emptyList()
      var i = 12
      fun skipName() {
        while (i < n) {
          val len = buf[i].toInt() and 0xff
          if (len == 0) { i += 1; return }
          if ((len and 0xc0) == 0xc0) { i += 2; return }
          i += len + 1
        }
      }
      repeat(u16(4)) { skipName(); i += 4 }
      val out = mutableListOf<String>()
      repeat(u16(6)) {
        skipName()
        if (i + 10 > n) return out
        val type = u16(i); val cls = u16(i + 2); val rdlen = u16(i + 8)
        i += 10
        if (i + rdlen > n) return out
        if (type == 1 && cls == 1 && rdlen == 4) {
          out.add((0 until 4).joinToString(".") { k -> (buf[i + k].toInt() and 0xff).toString() })
        }
        i += rdlen
      }
      return out
    }
  }

  private fun openSettings(action: String): Boolean {
    val ctx = appContext.reactContext ?: return false
    for (a in listOf(action, Settings.ACTION_WIRELESS_SETTINGS, Settings.ACTION_SETTINGS)) {
      try {
        ctx.startActivity(Intent(a).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        return true
      } catch (e: Exception) {
        // try the next, more general screen
      }
    }
    return false
  }

  override fun definition() = ModuleDefinition {
    Name("AfribitNetwork")

    /** This phone's IPv4 address on the Wi-Fi network, or null when not on Wi-Fi. */
    Function("wifiIpv4") {
      val cm = connectivity() ?: return@Function null
      val wifi = wifiNetwork(cm) ?: return@Function null
      cm.getLinkProperties(wifi)?.linkAddresses
        ?.map { it.address }
        ?.firstOrNull { it is Inet4Address && !it.isLoopbackAddress }
        ?.hostAddress
    }

    /** GET over the Wi-Fi network only. status 0 means not on Wi-Fi or the request failed. */
    AsyncFunction("wifiGet") { url: String, timeoutMs: Int, maxBytes: Int ->
      val none = mapOf("status" to 0, "body" to "", "onWifi" to false, "tooLarge" to false)
      val cm = connectivity() ?: return@AsyncFunction none
      val wifi = wifiNetwork(cm) ?: return@AsyncFunction none
      val target = URL(url)
      if (target.protocol != "https") throw IllegalArgumentException("https only")
      val conn = try {
        wifi.openConnection(target) as HttpsURLConnection
      } catch (e: Exception) {
        return@AsyncFunction none + ("onWifi" to true)
      }
      try {
        conn.connectTimeout = timeoutMs
        conn.readTimeout = timeoutMs
        conn.instanceFollowRedirects = false
        conn.useCaches = false
        val status = conn.responseCode
        val stream = if (status in 200..299) conn.inputStream else conn.errorStream
        val out = ByteArrayOutputStream()
        var tooLarge = false
        stream?.use { input ->
          val buf = ByteArray(1024)
          while (true) {
            val n = input.read(buf)
            if (n < 0) break
            if (out.size() + n > maxBytes) { tooLarge = true; break }
            out.write(buf, 0, n)
          }
        }
        mapOf(
          "status" to status,
          "body" to if (tooLarge) "" else out.toString(Charsets.UTF_8.name()),
          "onWifi" to true,
          "tooLarge" to tooLarge,
        )
      } catch (e: Exception) {
        none + ("onWifi" to true)
      } finally {
        conn.disconnect()
      }
    }

    /**
     * Why the phone might not see the mesh although the Wi-Fi does: compares what the
     * Wi-Fi's own DNS says about [host] with what the phone's normal lookup says, and
     * reports a strict Private DNS hostname or an active VPN. Reads settings only.
     */
    AsyncFunction("meshDnsCheck") { host: String, timeoutMs: Int ->
      val cm = connectivity()
      val wifi = cm?.let { wifiNetwork(it) }
      if (cm == null || wifi == null) {
        return@AsyncFunction mapOf("onWifi" to false, "privateDnsHost" to null, "vpn" to false,
          "wifiAnswer" to emptyList<String>(), "systemAnswer" to emptyList<String>(), "manufacturer" to Build.MANUFACTURER)
      }
      val lp = cm.getLinkProperties(wifi)
      val strict = if (Build.VERSION.SDK_INT >= 28) lp?.privateDnsServerName else null
      @Suppress("DEPRECATION")
      val vpn = cm.allNetworks.any { n -> cm.getNetworkCapabilities(n)?.hasTransport(NetworkCapabilities.TRANSPORT_VPN) == true }
      val servers = lp?.dnsServers?.filterIsInstance<Inet4Address>().orEmpty()
      var wifiAnswer = emptyList<String>()
      for (server in servers.take(2)) {
        wifiAnswer = try { wifiDnsA(wifi, server, host, timeoutMs) } catch (e: Exception) { emptyList() }
        if (wifiAnswer.isNotEmpty()) break
      }
      val systemAnswer = try {
        wifi.getAllByName(host).filterIsInstance<Inet4Address>().mapNotNull { it.hostAddress }
      } catch (e: Exception) { emptyList() }
      mapOf("onWifi" to true, "privateDnsHost" to strict, "vpn" to vpn,
        "wifiAnswer" to wifiAnswer, "systemAnswer" to systemAnswer, "manufacturer" to Build.MANUFACTURER)
    }

    /** Opens the screen holding Private DNS (inside network settings) or VPN settings. */
    Function("openNetworkSettings") { which: String ->
      openSettings(if (which == "vpn") Settings.ACTION_VPN_SETTINGS else Settings.ACTION_WIRELESS_SETTINGS)
    }
  }
}
