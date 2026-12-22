import Foundation
import Security

/// Secrets in the Keychain. They stay on this phone: not in a backup, and not on the person's other devices.
enum Vault {
  private static func item(_ name: String) -> [CFString: Any] {
    [kSecClass: kSecClassGenericPassword, kSecAttrService: "elpis", kSecAttrAccount: name]
  }

  static func read(_ name: String) -> String? {
    var found: CFTypeRef?
    let ask = item(name).merging([kSecReturnData: true, kSecMatchLimit: kSecMatchLimitOne]) { $1 }
    guard SecItemCopyMatching(ask as CFDictionary, &found) == errSecSuccess, let data = found as? Data else { return nil }
    return String(data: data, encoding: .utf8)
  }

  static func write(_ secret: String, _ name: String) {
    SecItemDelete(item(name) as CFDictionary)
    let new = item(name).merging([
      kSecValueData: Data(secret.utf8),
      kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
    ]) { $1 }
    let status = SecItemAdd(new as CFDictionary, nil)
    if status != errSecSuccess { NSLog("Elpis couldn't keep a secret: \(status)") }
  }
}
