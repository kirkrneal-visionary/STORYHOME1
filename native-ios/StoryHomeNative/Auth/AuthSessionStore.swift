import Foundation
import Observation
import Supabase

@MainActor
@Observable
final class AuthSessionStore {
  private(set) var session: Session?
  private(set) var isBootstrapping = true
  private(set) var lastError: String?
  private(set) var profilePurpose: String?
  private(set) var profileKind: String?

  private let client: SupabaseClient?

  init() {
    if AppConfig.isConfigured {
      client = SupabaseClient(
        supabaseURL: AppConfig.supabaseURL,
        supabaseKey: AppConfig.supabaseAnonKey
      )
    } else {
      client = nil
    }
  }

  var isSignedIn: Bool { session != nil }
  var accessToken: String? { session?.accessToken }
  var email: String? { session?.user.email }

  /// Display name for chrome — email local-part until a profile name field is ported.
  var displayName: String {
    guard let email else { return "Story Home" }
    let local = email.split(separator: "@").first.map(String.init) ?? email
    return local
      .replacingOccurrences(of: ".", with: " ")
      .replacingOccurrences(of: "_", with: " ")
      .split(separator: " ")
      .map { part in
        guard let first = part.first else { return String(part) }
        return String(first).uppercased() + part.dropFirst().lowercased()
      }
      .joined(separator: " ")
  }

  var initials: String {
    let parts = displayName.split(separator: " ").prefix(2)
    let letters = parts.compactMap { $0.first.map(String.init) }
    if letters.isEmpty { return "SH" }
    return letters.joined().uppercased()
  }

  /// Short account label for drawer / profile (mirrors web `accountLabel` / dock kind).
  var accountKindLabel: String {
    let purpose = profilePurpose ?? ""
    let kind = profileKind ?? ""
    if purpose == "managing_broker" { return "Office" }
    if purpose == "other_professional" { return "Pro" }
    if purpose == "individual_pro" { return "Pro" }
    if kind == "broker" { return "Broker" }
    if kind == "agent" || kind == "pro" { return "Pro" }
    if kind == "seller" { return "Seller" }
    if purpose == "consumer" || purpose.isEmpty { return "Consumer" }
    return "Account"
  }

  /// Story Pro gate mirrors server `mayUseStoryPro` intent for chrome only.
  /// Real API access is still enforced by `requireStoryPro` on the server.
  var mayUseStoryProChrome: Bool {
    let purpose = profilePurpose ?? ""
    let kind = profileKind ?? ""
    if purpose == "individual_pro" || purpose == "managing_broker" { return true }
    if purpose.isEmpty, kind == "agent" || kind == "broker" { return true }
    return false
  }

  func bootstrap() async {
    defer { isBootstrapping = false }
    guard let client else {
      lastError = AppConfig.configurationProblem
        ?? "Supabase is not set up. In Xcode, open Info.plist and set SUPABASE_URL, SUPABASE_ANON_KEY, and API_BASE_URL."
      return
    }
    do {
      session = try await client.auth.session
      await refreshProfile()
    } catch {
      session = nil
    }
  }

  func signIn(email: String, password: String) async {
    lastError = nil
    guard let client else {
      lastError = AppConfig.configurationProblem
        ?? "Supabase is not set up. In Xcode, open Info.plist and set SUPABASE_URL, SUPABASE_ANON_KEY, and API_BASE_URL."
      return
    }
    do {
      let result = try await client.auth.signIn(
        email: email.trimmingCharacters(in: .whitespacesAndNewlines),
        password: password
      )
      session = result
      await refreshProfile()
    } catch {
      lastError = Self.friendlyAuthError(error)
    }
  }

  func signOut() async {
    lastError = nil
    guard let client else { return }
    do {
      try await client.auth.signOut()
    } catch {
      lastError = error.localizedDescription
    }
    session = nil
    profilePurpose = nil
    profileKind = nil
  }

  func refreshSessionIfNeeded() async {
    guard let client else { return }
    do {
      session = try await client.auth.refreshSession()
    } catch {
      // Keep existing session until forced logout / next call fails.
    }
  }

  private func refreshProfile() async {
    guard let client, let userId = session?.user.id else {
      profilePurpose = nil
      profileKind = nil
      return
    }
    do {
      struct ProfileRow: Decodable {
        let account_purpose: String?
        let account_kind: String?
      }
      let row: ProfileRow = try await client
        .from("profiles")
        .select("account_purpose, account_kind")
        .eq("id", value: userId.uuidString)
        .single()
        .execute()
        .value
      profilePurpose = row.account_purpose
      profileKind = row.account_kind
    } catch {
      // Profile read failure does not invent Pro access; APIs still gate.
      profilePurpose = nil
      profileKind = nil
    }
  }

  private static func friendlyAuthError(_ error: Error) -> String {
    let text = error.localizedDescription
    if text.localizedCaseInsensitiveContains("invalid login") {
      return "Email or password is wrong."
    }
    if text.localizedCaseInsensitiveContains("email not confirmed") {
      return "Confirm your email, then sign in again."
    }
    return text
  }
}
