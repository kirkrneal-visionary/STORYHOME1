import Foundation

enum AppConfig {
  static var supabaseURL: URL {
    url(for: "SUPABASE_URL") ?? URL(string: "https://example.supabase.co")!
  }

  static var supabaseAnonKey: String {
    string(for: "SUPABASE_ANON_KEY") ?? ""
  }

  /// Hosted site origin used for `/api/*` (www == eqmg deployment).
  static var apiBaseURL: URL {
    url(for: "API_BASE_URL") ?? URL(string: "https://www.storyhome.app")!
  }

  static var isConfigured: Bool {
    configurationProblem == nil
  }

  /// Human-readable reason Sign-in cannot talk to Supabase, or `nil` when ready.
  static var configurationProblem: String? {
    let key = supabaseAnonKey.trimmingCharacters(in: .whitespacesAndNewlines)
    if key.isEmpty || Self.placeholderKeys.contains(key) {
      return Self.setupHint
    }
    guard let host = supabaseURL.host,
          !host.isEmpty,
          !Self.placeholderHosts.contains(host)
    else {
      return Self.setupHint
    }
    return nil
  }

  private static let setupHint =
    "Supabase is not set up. In Xcode, open Info.plist and set SUPABASE_URL, SUPABASE_ANON_KEY, and API_BASE_URL (use real https:// URLs — plist is fine)."

  private static let placeholderKeys: Set<String> = [
    "REPLACE_ME",
    "YOUR_ANON_KEY",
  ]

  private static let placeholderHosts: Set<String> = [
    "example.supabase.co",
    "YOUR_PROJECT.supabase.co",
  ]

  /// Optional machine-local plist in the app bundle (copy Secrets.example.plist → Secrets.plist).
  /// Checked before Info.plist so Macs can avoid xcconfig entirely.
  private static let secretsPlist: [String: Any]? = {
    for name in ["Secrets", "Config"] {
      guard let url = Bundle.main.url(forResource: name, withExtension: "plist"),
            let data = try? Data(contentsOf: url),
            let obj = try? PropertyListSerialization.propertyList(from: data, format: nil),
            let dict = obj as? [String: Any]
      else { continue }
      return dict
    }
    return nil
  }()

  private static func string(for key: String) -> String? {
    if let raw = secretsPlist?[key] as? String {
      let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
      if !trimmed.isEmpty { return trimmed }
    }
    guard let raw = Bundle.main.object(forInfoDictionaryKey: key) as? String else { return nil }
    let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
    return trimmed.isEmpty ? nil : trimmed
  }

  private static func url(for key: String) -> URL? {
    guard let raw = string(for: key) else { return nil }
    return URL(string: raw)
  }
}
