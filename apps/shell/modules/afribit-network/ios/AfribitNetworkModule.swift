import ExpoModulesCore

/// iOS has no per-request network binding for this case; the shell falls back to fetch,
/// which iOS sends over the associated Wi-Fi. `unsupported` tells the caller to do that.
public class AfribitNetworkModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AfribitNetwork")

    Function("wifiIpv4") { () -> String? in
      nil
    }

    AsyncFunction("wifiGet") { (_ url: String, _ timeoutMs: Int, _ maxBytes: Int) -> [String: Any] in
      ["status": 0, "body": "", "onWifi": false, "tooLarge": false, "unsupported": true]
    }

    AsyncFunction("meshDnsCheck") { (_ host: String, _ timeoutMs: Int) -> [String: Any] in
      ["onWifi": false, "vpn": false, "wifiAnswer": [String](), "systemAnswer": [String](), "manufacturer": "Apple", "unsupported": true]
    }

    Function("openNetworkSettings") { (_ which: String) -> Bool in
      false
    }
  }
}
