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
    let key = supabaseAnonKey
    guard !key.isEmpty,
          key != "REPLACE_ME",
          key != "YOUR_ANON_KEY"
    else { return false }
    guard let host = supabaseURL.host,
          host != "example.supabase.co",
          host != "YOUR_PROJECT.supabase.co"
    else { return false }
    return true
  }

  private static func string(for key: String) -> String? {
    Bundle.main.object(forInfoDictionaryKey: key) as? String
  }

  private static func url(for key: String) -> URL? {
    guard let raw = string(for: key)?.trimmingCharacters(in: .whitespacesAndNewlines),
          !raw.isEmpty
    else { return nil }
    return URL(string: raw)
  }
}
