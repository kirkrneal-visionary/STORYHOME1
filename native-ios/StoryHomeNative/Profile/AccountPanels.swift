import Foundation
import Supabase
import SwiftUI

// MARK: - Username

struct AccountUsernamePanel: View {
  @Environment(AuthSessionStore.self) private var auth
  @State private var draft = ""
  @State private var status: String?
  @State private var availability: String?
  @State private var busy = false

  private let api = StoryHomeAPIClient()

  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      Text("USERNAME")
        .font(StoryHomeType.monoSection)
        .tracking(1.2)
        .foregroundStyle(StoryHomeColors.gold)

      Text("Public @username. It is not authorization and not your display name.")
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.muted)

      if let current = auth.username, !current.isEmpty {
        Text("@\(current)")
          .font(StoryHomeType.section)
          .foregroundStyle(StoryHomeColors.paper)
      }

      HStack {
        Text("@")
          .foregroundStyle(StoryHomeColors.muted)
        TextField("username", text: $draft)
          .textInputAutocapitalization(.never)
          .autocorrectionDisabled()
          .font(StoryHomeType.ui)
          .foregroundStyle(StoryHomeColors.paper)
          .onChange(of: draft) { _, _ in
            Task { await checkAvailability() }
          }
      }
      .padding(12)
      .background(StoryHomeColors.env2)
      .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))

      if let availability {
        Text(availability)
          .font(StoryHomeType.caption)
          .foregroundStyle(StoryHomeColors.muted)
      }
      if let status {
        Text(status)
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.gold)
      }

      Button {
        Task { await claim() }
      } label: {
        Text(busy ? "Saving…" : "Save username")
          .font(StoryHomeType.control)
          .fontWeight(.bold)
          .frame(maxWidth: .infinity)
          .padding(.vertical, 12)
          .background(StoryHomeColors.gold)
          .foregroundStyle(StoryHomeColors.navy)
          .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
      }
      .buttonStyle(.plain)
      .disabled(busy || draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
    }
    .task {
      await auth.refreshUsername()
      if let u = auth.username { draft = u }
    }
  }

  private func checkAvailability() async {
    let q = draft.trimmingCharacters(in: .whitespacesAndNewlines)
    guard q.count >= 4, let token = auth.accessToken else {
      availability = nil
      return
    }
    do {
      let payload = try await api.checkUsernameAvailability(accessToken: token, query: q)
      switch payload.status {
      case "available":
        availability = payload.normalized.map { "@\($0) is available" } ?? "Available"
      case "invalid":
        availability = "Use 4–20 letters, numbers, or underscore."
      case "unavailable":
        availability = "That username is taken."
      default:
        availability = payload.error
      }
    } catch {
      availability = nil
    }
  }

  private func claim() async {
    guard let token = auth.accessToken else { return }
    busy = true
    status = nil
    defer { busy = false }
    do {
      let payload = try await api.claimUsername(
        accessToken: token,
        username: draft.trimmingCharacters(in: .whitespacesAndNewlines)
      )
      if payload.ok == true {
        let saved = payload.username ?? draft.lowercased()
        auth.setUsernameLocal(saved)
        draft = saved
        status = "Saved @\(saved)."
      } else {
        status = payload.error ?? "Couldn't save that username."
      }
    } catch {
      status = error.localizedDescription
    }
  }
}

// MARK: - Security

struct AccountSecurityPanel: View {
  @Environment(AuthSessionStore.self) private var auth

  @State private var emailStatus: SecurityStatusPayload?
  @State private var note: String?
  @State private var busy = false

  @State private var currentPassword = ""
  @State private var newPassword = ""
  @State private var newEmail = ""
  @State private var emailPassword = ""

  private let api = StoryHomeAPIClient()

  var body: some View {
    VStack(alignment: .leading, spacing: 14) {
      Text("SECURITY")
        .font(StoryHomeType.monoSection)
        .tracking(1.2)
        .foregroundStyle(StoryHomeColors.gold)

      Text("Password and email changes use the same account APIs as the website. Story Home is password-only — no verification codes.")
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.muted)

      if let emailStatus {
        Text(
          [
            emailStatus.email,
            emailStatus.emailConfirmed == true ? "Email confirmed" : "Email not confirmed",
          ]
          .compactMap { $0 }
          .joined(separator: " · ")
        )
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.muted)
      }

      if let note {
        Text(note)
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.gold)
      }

      passwordBlock
      emailBlock
      signOutEverywhereBlock
    }
    .task { await loadStatus() }
  }

  private var passwordBlock: some View {
    VStack(alignment: .leading, spacing: 8) {
      Text("Change password")
        .font(StoryHomeType.cardTitle)
        .foregroundStyle(StoryHomeColors.paper)
      Text("At least 6 characters.")
        .font(StoryHomeType.caption)
        .foregroundStyle(StoryHomeColors.muted)
      secureField("Current password", text: $currentPassword)
      secureField("New password", text: $newPassword)
      Button {
        Task { await changePassword() }
      } label: {
        Text(busy ? "Updating…" : "Update password")
          .font(StoryHomeType.control)
          .fontWeight(.semibold)
          .foregroundStyle(StoryHomeColors.gold)
      }
      .buttonStyle(.plain)
      .disabled(busy)
    }
    .padding(14)
    .background(StoryHomeColors.env2.opacity(0.7))
    .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
  }

  private var emailBlock: some View {
    VStack(alignment: .leading, spacing: 8) {
      Text("Change email")
        .font(StoryHomeType.cardTitle)
        .foregroundStyle(StoryHomeColors.paper)
      Text("We'll send a confirmation to the new inbox.")
        .font(StoryHomeType.caption)
        .foregroundStyle(StoryHomeColors.muted)
      TextField("New email", text: $newEmail)
        .textInputAutocapitalization(.never)
        .keyboardType(.emailAddress)
        .font(StoryHomeType.ui)
        .foregroundStyle(StoryHomeColors.paper)
        .padding(12)
        .background(StoryHomeColors.env0.opacity(0.45))
        .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
      secureField("Current password", text: $emailPassword)
      Button {
        Task { await changeEmail() }
      } label: {
        Text("Start email change")
          .font(StoryHomeType.control)
          .fontWeight(.semibold)
          .foregroundStyle(StoryHomeColors.gold)
      }
      .buttonStyle(.plain)
      .disabled(busy)
    }
    .padding(14)
    .background(StoryHomeColors.env2.opacity(0.7))
    .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
  }

  private var signOutEverywhereBlock: some View {
    VStack(alignment: .leading, spacing: 8) {
      Text("Sign out everywhere")
        .font(StoryHomeType.cardTitle)
        .foregroundStyle(StoryHomeColors.paper)
      Text("Ends this login on every device. Other devices notice via forced logout.")
        .font(StoryHomeType.caption)
        .foregroundStyle(StoryHomeColors.muted)
      Button {
        Task { await signOutAll() }
      } label: {
        Text("Sign out all devices")
          .font(StoryHomeType.control)
          .fontWeight(.bold)
          .frame(maxWidth: .infinity)
          .padding(.vertical, 12)
          .background(StoryHomeColors.navy)
          .foregroundStyle(StoryHomeColors.gold)
          .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
      }
      .buttonStyle(.plain)
      .disabled(busy)
    }
    .padding(14)
    .background(StoryHomeColors.env2.opacity(0.7))
    .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
  }

  private func secureField(_ title: String, text: Binding<String>) -> some View {
    SecureField(title, text: text)
      .font(StoryHomeType.ui)
      .foregroundStyle(StoryHomeColors.paper)
      .padding(12)
      .background(StoryHomeColors.env0.opacity(0.45))
      .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
  }

  private func loadStatus() async {
    guard let token = auth.accessToken else { return }
    do {
      emailStatus = try await api.getSecurityStatus(accessToken: token)
    } catch {
      note = error.localizedDescription
    }
  }

  private func changePassword() async {
    guard let token = auth.accessToken else { return }
    let next = newPassword
    guard Array(next).count >= 6 else {
      note = "Use at least 6 characters."
      return
    }
    busy = true
    note = nil
    defer { busy = false }
    do {
      let payload = try await api.changePassword(
        accessToken: token,
        currentPassword: currentPassword,
        newPassword: next
      )
      if payload.ok == true {
        note = "Password updated."
        currentPassword = ""
        newPassword = ""
      } else {
        note = payload.error ?? "Unable to update password."
      }
    } catch {
      note = error.localizedDescription
    }
  }

  private func changeEmail() async {
    guard let token = auth.accessToken else { return }
    busy = true
    note = nil
    defer { busy = false }
    do {
      let payload = try await api.changeEmail(
        accessToken: token,
        email: newEmail.trimmingCharacters(in: .whitespacesAndNewlines),
        currentPassword: emailPassword
      )
      if payload.ok == true {
        note = payload.message ?? "Check the new inbox to confirm the change."
        newEmail = ""
        emailPassword = ""
        await loadStatus()
      } else {
        note = payload.error ?? "Unable to start that email change."
      }
    } catch {
      note = error.localizedDescription
    }
  }

  private func signOutAll() async {
    guard let token = auth.accessToken else { return }
    busy = true
    note = nil
    defer { busy = false }
    do {
      let payload = try await api.signOutEverywhere(accessToken: token)
      if payload.ok == true {
        await auth.signOutLocal()
      } else {
        note = payload.error ?? "Couldn't sign out everywhere."
      }
    } catch {
      // Server may have already signed out globally — clear local chrome.
      await auth.signOutLocal()
    }
  }
}

// MARK: - Agent World (public profile preview for this login)

struct AgentWorldView: View {
  @Environment(AuthSessionStore.self) private var auth
  @Environment(ListingCatalog.self) private var catalog
  /// When nil, shows the signed-in agent's world.
  var agentId: String? = nil

  @State private var agent: AgentWorldProfile?
  @State private var listings: [MarketListing] = []
  @State private var status: String?
  @State private var busy = false

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 16) {
        Text("Agent World")
          .font(StoryHomeType.pageTitle)
          .foregroundStyle(StoryHomeColors.paper)
        Text("Public professional page — same profile + listings as the website. County Stories publish stays off.")
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.muted)

        if let status {
          Text(status)
            .font(StoryHomeType.meta)
            .foregroundStyle(StoryHomeColors.gold)
        }

        if busy && agent == nil {
          ProgressView().tint(StoryHomeColors.gold)
        } else if let agent {
          HStack(spacing: 14) {
            if let url = agent.photoURL {
              AsyncImage(url: url) { phase in
                switch phase {
                case .success(let image):
                  image.resizable().scaledToFill()
                default:
                  StoryInitialsAvatar(initials: agent.initials, size: 72)
                }
              }
              .frame(width: 72, height: 72)
              .clipShape(Circle())
            } else {
              StoryInitialsAvatar(initials: agent.initials, size: 72)
            }
            VStack(alignment: .leading, spacing: 4) {
              Text(agent.fullName)
                .font(StoryHomeType.section)
                .foregroundStyle(StoryHomeColors.paper)
              Text(
                [agent.roleLabel, agent.city]
                  .filter { !$0.isEmpty }
                  .joined(separator: " · ")
              )
              .font(StoryHomeType.meta)
              .foregroundStyle(StoryHomeColors.muted)
              if agent.reviewCount > 0 {
                Text(String(format: "%.1f · %d reviews", agent.starRating, agent.reviewCount))
                  .font(StoryHomeType.caption)
                  .foregroundStyle(StoryHomeColors.gold)
              }
            }
          }

          if !agent.bio.isEmpty {
            Text(agent.bio)
              .font(StoryHomeType.ui)
              .foregroundStyle(StoryHomeColors.paper)
          }

          Text("LISTINGS")
            .font(StoryHomeType.monoSection)
            .tracking(1.2)
            .foregroundStyle(StoryHomeColors.gold)
            .padding(.top, 8)

          if listings.isEmpty {
            Text("No public listings on this Agent World yet.")
              .font(StoryHomeType.meta)
              .foregroundStyle(StoryHomeColors.muted)
          } else {
            ForEach(listings) { listing in
              ListingCardView(listing: listing, dense: true)
            }
          }
        }
      }
      .padding(16)
      .padding(.bottom, 40)
    }
    .background(StoryHomeColors.env1)
    .task { await load() }
  }

  private func load() async {
    guard let client = auth.supabaseClient else {
      status = "Sign in required."
      return
    }
    let id = (agentId ?? auth.userId)?.lowercased()
    guard let id else {
      status = "No agent id."
      return
    }
    busy = true
    status = nil
    defer { busy = false }
    do {
      struct Row: Decodable {
        let id: String
        let full_name: String?
        let initials: String?
        let professional_role: String?
        let primary_market_city: String?
        let star_rating: Double?
        let review_count: Int?
        let bio: String?
        let avatar_url: String?
        let photo_url: String?
      }
      let row: Row = try await client
        .from("profiles")
        .select(
          "id, full_name, initials, professional_role, primary_market_city, star_rating, review_count, bio, avatar_url, photo_url"
        )
        .eq("id", value: id)
        .single()
        .execute()
        .value
      let name = row.full_name ?? "Story Home Agent"
      let initials = row.initials
        ?? String(name.split(separator: " ").prefix(2).compactMap(\.first)).uppercased()
      agent = AgentWorldProfile(
        id: row.id,
        fullName: name,
        initials: initials.isEmpty ? "SH" : initials,
        role: row.professional_role ?? "agent",
        city: row.primary_market_city ?? "East Texas",
        bio: row.bio ?? "",
        photoURL: (row.photo_url ?? row.avatar_url).flatMap(URL.init(string:)),
        starRating: row.star_rating ?? 0,
        reviewCount: row.review_count ?? 0
      )

      await catalog.reload(client: client)
      listings = catalog.mine(agentId: id)
    } catch {
      status = error.localizedDescription
      agent = nil
      listings = []
    }
  }
}

private struct AgentWorldProfile {
  let id: String
  let fullName: String
  let initials: String
  let role: String
  let city: String
  let bio: String
  let photoURL: URL?
  let starRating: Double
  let reviewCount: Int

  var roleLabel: String {
    role.replacingOccurrences(of: "_", with: " ")
  }
}
