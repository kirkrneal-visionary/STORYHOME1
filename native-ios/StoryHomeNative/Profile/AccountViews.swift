import Foundation
import Supabase
import SwiftUI

struct ProfileView: View {
  @Environment(AuthSessionStore.self) private var auth
  @Environment(AppNavigation.self) private var nav
  var openDrawer: () -> Void

  @State private var fullName = ""
  @State private var phone = ""
  @State private var website = ""
  @State private var bio = ""
  @State private var note = ""
  @State private var saving = false
  @State private var showContact = false
  @State private var showAgentWorld = false
  @State private var showSecurity = false
  /// Prevents server hydrate from wiping in-progress edits (incl. after a failed Save).
  @State private var draftDirty = false
  @State private var hydrating = false

  var body: some View {
    NavigationStack {
      ZStack(alignment: .top) {
        StoryAtmosphereBackground()
        VStack(spacing: 0) {
          OverlayHeader(openDrawer: openDrawer)
          ScrollView {
            VStack(alignment: .leading, spacing: 22) {
              identity
              purposeCopy
              shortcuts
              if auth.mayUseStoryProChrome {
                shortcut("Agent World", fill: false) { showAgentWorld = true }
              }
              profileForm
              AccountUsernamePanel()
              Button {
                showSecurity = true
              } label: {
                Text("Security settings")
                  .font(StoryHomeType.control)
                  .fontWeight(.semibold)
                  .frame(maxWidth: .infinity)
                  .padding(.vertical, 12)
                  .background(StoryHomeColors.env2)
                  .foregroundStyle(StoryHomeColors.paper)
                  .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
              }
              .buttonStyle(.plain)
              Button("Sign out") {
                Task { await auth.signOut() }
              }
              .font(StoryHomeType.control)
              .foregroundStyle(StoryHomeColors.paper.opacity(0.7))
              .padding(.top, 8)
            }
            .padding(.horizontal, 16)
            .padding(.top, 8)
            .padding(.bottom, 120)
          }
        }
      }
      .onAppear {
        if !draftDirty { hydrate() }
      }
      .onChange(of: auth.fullName) { _, _ in
        if !draftDirty { hydrate() }
      }
      .onChange(of: fullName) { _, _ in markDraftDirty() }
      .onChange(of: phone) { _, _ in markDraftDirty() }
      .onChange(of: website) { _, _ in markDraftDirty() }
      .onChange(of: bio) { _, _ in markDraftDirty() }
      .sheet(isPresented: $showContact) {
        ContactView()
          .presentationDetents([.medium])
          .presentationBackground(StoryHomeColors.env1)
      }
      .sheet(isPresented: $showAgentWorld) {
        NavigationStack {
          AgentWorldView()
            .toolbar {
              ToolbarItem(placement: .cancellationAction) {
                Button("Close") { showAgentWorld = false }
                  .foregroundStyle(StoryHomeColors.gold)
              }
            }
        }
        .presentationDetents([.large])
        .presentationBackground(StoryHomeColors.env1)
      }
      .sheet(isPresented: $showSecurity) {
        NavigationStack {
          ScrollView {
            AccountSecurityPanel()
              .padding(16)
          }
          .background(StoryHomeColors.env1)
          .navigationTitle("Security")
          .toolbar {
            ToolbarItem(placement: .cancellationAction) {
              Button("Close") { showSecurity = false }
                .foregroundStyle(StoryHomeColors.gold)
            }
          }
        }
        .presentationDetents([.large])
        .presentationBackground(StoryHomeColors.env1)
      }
    }
  }

  private func markDraftDirty() {
    guard !hydrating else { return }
    draftDirty = true
  }

  private var identity: some View {
    HStack(spacing: 14) {
      if let url = auth.photoURL {
        AsyncImage(url: url) { phase in
          switch phase {
          case .success(let image):
            image.resizable().scaledToFill()
          default:
            StoryInitialsAvatar(initials: auth.initials, size: 64)
          }
        }
        .frame(width: 64, height: 64)
        .clipShape(Circle())
      } else {
        StoryInitialsAvatar(initials: auth.initials, size: 64)
      }
      VStack(alignment: .leading, spacing: 6) {
        Text(auth.displayName)
          .font(.system(size: 22, weight: .semibold))
          .foregroundStyle(StoryHomeColors.paper)
        if let username = auth.username, !username.isEmpty {
          Text("@\(username)")
            .font(StoryHomeType.meta)
            .foregroundStyle(StoryHomeColors.gold)
        }
        Text(auth.email ?? "Signed in")
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.muted)
          .lineLimit(1)
        Text(auth.accountKindLabel.uppercased())
          .font(StoryHomeType.monoMeta)
          .tracking(0.8)
          .foregroundStyle(StoryHomeColors.gold)
      }
    }
  }

  private var purposeCopy: some View {
    Text(auth.profileBlurb)
      .font(StoryHomeType.meta)
      .foregroundStyle(StoryHomeColors.muted)
      .fixedSize(horizontal: false, vertical: true)
  }

  private var shortcuts: some View {
    VStack(spacing: 10) {
      if auth.mayUseStoryProChrome {
        shortcut("Story Pro", fill: true) { nav.openPro() }
        shortcut("Archie Research", fill: false) { nav.openArchie(.research) }
      } else {
        shortcut("My Home", fill: true) { nav.openMyHome() }
        shortcut("My Suites", fill: false) { nav.openSuites() }
      }
      shortcut("Marketplace", fill: false) { nav.openMarketplace() }
      Button("Contact") { showContact = true }
        .font(StoryHomeType.control)
        .fontWeight(.semibold)
        .foregroundStyle(StoryHomeColors.gold)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
  }

  private func shortcut(_ title: String, fill: Bool, action: @escaping () -> Void) -> some View {
    Button(action: action) {
      Text(title)
        .font(StoryHomeType.control)
        .fontWeight(.semibold)
        .frame(maxWidth: .infinity)
        .padding(.vertical, 12)
        .background(fill ? StoryHomeColors.gold : StoryHomeColors.env2)
        .foregroundStyle(fill ? StoryHomeColors.navy : StoryHomeColors.paper)
        .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
    }
    .buttonStyle(.plain)
  }

  private var profileForm: some View {
    VStack(alignment: .leading, spacing: 12) {
      Text("PROFILE")
        .font(StoryHomeType.monoSection)
        .tracking(1.2)
        .foregroundStyle(StoryHomeColors.gold)

      field("Display name", text: $fullName)
      Text("Display name is public. It is not your legal name or @username.")
        .font(StoryHomeType.caption)
        .foregroundStyle(StoryHomeColors.muted)
      field("Phone", text: $phone)
        .keyboardType(.phonePad)
      field("Website", text: $website)
        .textInputAutocapitalization(.never)
        .keyboardType(.URL)
      VStack(alignment: .leading, spacing: 6) {
        Text("Bio")
          .font(StoryHomeType.control)
          .foregroundStyle(StoryHomeColors.muted)
        TextField("Bio", text: $bio, axis: .vertical)
          .font(StoryHomeType.ui)
          .foregroundStyle(StoryHomeColors.paper)
          .lineLimit(3...6)
          .padding(12)
          .background(StoryHomeColors.env2)
          .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
      }

      if !note.isEmpty {
        Text(note)
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.gold)
      }

      Button {
        Task { await save() }
      } label: {
        Text(saving ? "Saving…" : "Save")
          .font(StoryHomeType.control)
          .fontWeight(.bold)
          .frame(maxWidth: .infinity)
          .padding(.vertical, 14)
          .background(StoryHomeColors.gold)
          .foregroundStyle(StoryHomeColors.navy)
          .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
      }
      .disabled(saving)
      .buttonStyle(.plain)
    }
  }

  private func field(_ label: String, text: Binding<String>) -> some View {
    VStack(alignment: .leading, spacing: 6) {
      Text(label)
        .font(StoryHomeType.control)
        .foregroundStyle(StoryHomeColors.muted)
      TextField(label, text: text)
        .font(StoryHomeType.ui)
        .foregroundStyle(StoryHomeColors.paper)
        .padding(12)
        .background(StoryHomeColors.env2)
        .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
    }
  }

  private func hydrate() {
    hydrating = true
    fullName = auth.fullName ?? ""
    phone = auth.phone ?? ""
    website = auth.website ?? ""
    bio = auth.bio ?? ""
    draftDirty = false
    // onChange can fire after this stack frame — clear the gate next turn.
    DispatchQueue.main.async { hydrating = false }
  }

  private func save() async {
    saving = true
    note = ""
    defer { saving = false }
    let draftName = fullName
    let draftPhone = phone
    let draftWebsite = website
    let draftBio = bio
    do {
      try await auth.updateProfile(
        fullName: draftName,
        phone: draftPhone,
        website: draftWebsite,
        bio: draftBio
      )
      // Keep the typed draft; mark clean only after confirmed write.
      fullName = draftName
      phone = draftPhone
      website = draftWebsite
      bio = draftBio
      draftDirty = false
      note = "Saved."
    } catch {
      // Never wipe drafts on failure — restore typed values explicitly.
      fullName = draftName
      phone = draftPhone
      website = draftWebsite
      bio = draftBio
      draftDirty = true
      let detail = error.localizedDescription.trimmingCharacters(in: .whitespacesAndNewlines)
      if detail.isEmpty || detail.localizedCaseInsensitiveContains("couldn't save") {
        note = "Couldn't save your profile. Try again."
      } else {
        note = "Couldn't save your profile. \(detail)"
      }
    }
  }
}

struct ContactView: View {
  var body: some View {
    VStack(alignment: .leading, spacing: 16) {
      Text("Contact")
        .font(StoryHomeType.pageTitle)
        .foregroundStyle(StoryHomeColors.paper)
      Text("We’d love to hear from you — whether you’re a homeowner, a buyer, or an East Texas real estate professional.")
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.muted)
      contactBlock("General", address: "hello@storyhome.com")
      contactBlock("Accessibility & privacy requests", address: "privacy@storyhome.com")
      Spacer()
    }
    .padding(24)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(StoryHomeColors.env1)
  }

  private func contactBlock(_ label: String, address: String) -> some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(label.uppercased())
        .font(StoryHomeType.monoMeta)
        .foregroundStyle(StoryHomeColors.muted)
      Link(address, destination: URL(string: "mailto:\(address)")!)
        .font(StoryHomeType.section)
        .foregroundStyle(StoryHomeColors.gold)
    }
    .padding(16)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(StoryHomeColors.env2)
    .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
  }
}

struct MyHomeListView: View {
  @Environment(AuthSessionStore.self) private var auth
  var openDrawer: () -> Void

  @State private var homes: [HomeRow] = []
  @State private var status: String?
  @State private var busy = false

  var body: some View {
    ZStack(alignment: .top) {
      StoryAtmosphereBackground()
      VStack(spacing: 0) {
        OverlayHeader(openDrawer: openDrawer)
        if busy && homes.isEmpty {
          Spacer()
          ProgressView().tint(StoryHomeColors.gold)
          Spacer()
        } else {
          ScrollView {
            VStack(alignment: .leading, spacing: 14) {
              Text("My Home")
                .font(StoryHomeType.pageTitle)
                .foregroundStyle(StoryHomeColors.paper)
              Text("Private to this login. Not Archie.")
                .font(StoryHomeType.meta)
                .foregroundStyle(StoryHomeColors.muted)
              if let status {
                Text(status)
                  .font(StoryHomeType.meta)
                  .foregroundStyle(StoryHomeColors.gold)
              }
              if homes.isEmpty && !busy {
                Text("No homes yet.")
                  .font(StoryHomeType.ui)
                  .foregroundStyle(StoryHomeColors.muted)
                  .padding(.top, 8)
              }
              ForEach(homes) { home in
                VStack(alignment: .leading, spacing: 4) {
                  Text(home.nickname.isEmpty ? home.address : home.nickname)
                    .font(StoryHomeType.cardTitle)
                    .foregroundStyle(StoryHomeColors.paper)
                  Text([home.address, home.city, home.countyName].filter { !$0.isEmpty }.joined(separator: " · "))
                    .font(StoryHomeType.meta)
                    .foregroundStyle(StoryHomeColors.muted)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(14)
                .background(StoryHomeColors.env1)
                .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
              }
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 120)
          }
        }
      }
    }
    .task { await load() }
  }

  private func load() async {
    guard let client = auth.supabaseClient, let userId = auth.userId else { return }
    busy = true
    defer { busy = false }
    do {
      let rows: [HomeRowDTO] = try await client
        .from("homes")
        .select("id, nickname, address, city, county_name, state")
        .eq("owner_id", value: userId)
        .order("created_at", ascending: true)
        .execute()
        .value
      homes = rows.map(HomeRow.init)
    } catch {
      status = error.localizedDescription
    }
  }
}

struct SuitesListView: View {
  @Environment(AuthSessionStore.self) private var auth
  var openDrawer: () -> Void

  @State private var suites: [SuiteDTO] = []
  @State private var status: String?
  @State private var busy = false

  private let api = StoryHomeAPIClient()

  var body: some View {
    ZStack(alignment: .top) {
      StoryAtmosphereBackground()
      VStack(spacing: 0) {
        OverlayHeader(openDrawer: openDrawer)
        if busy && suites.isEmpty {
          Spacer()
          ProgressView().tint(StoryHomeColors.gold)
          Spacer()
        } else {
          ScrollView {
            VStack(alignment: .leading, spacing: 14) {
              Text("Suites")
                .font(StoryHomeType.pageTitle)
                .foregroundStyle(StoryHomeColors.paper)
              Text("Account albums. Same Suites as the website.")
                .font(StoryHomeType.meta)
                .foregroundStyle(StoryHomeColors.muted)
              if let status {
                Text(status)
                  .font(StoryHomeType.meta)
                  .foregroundStyle(StoryHomeColors.gold)
              }
              if suites.isEmpty && !busy {
                Text("No suites yet.")
                  .font(StoryHomeType.ui)
                  .foregroundStyle(StoryHomeColors.muted)
                  .padding(.top, 8)
              }
              ForEach(suites) { suite in
                VStack(alignment: .leading, spacing: 4) {
                  Text(suite.name)
                    .font(StoryHomeType.cardTitle)
                    .foregroundStyle(StoryHomeColors.paper)
                  if let count = suite.listingIds?.count {
                    Text("\(count) homes")
                      .font(StoryHomeType.meta)
                      .foregroundStyle(StoryHomeColors.muted)
                  }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(14)
                .background(StoryHomeColors.env1)
                .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
              }
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 120)
          }
        }
      }
    }
    .task { await load() }
  }

  private func load() async {
    guard let token = auth.accessToken else { return }
    busy = true
    defer { busy = false }
    do {
      let payload = try await api.listSuites(accessToken: token)
      suites = payload.suites
    } catch {
      status = error.localizedDescription
    }
  }
}

private struct HomeRow: Identifiable {
  let id: String
  let nickname: String
  let address: String
  let city: String
  let countyName: String

  init(_ row: HomeRowDTO) {
    id = row.id
    nickname = row.nickname ?? ""
    address = row.address ?? ""
    city = row.city ?? ""
    countyName = row.county_name ?? ""
  }
}

private struct HomeRowDTO: Decodable {
  let id: String
  let nickname: String?
  let address: String?
  let city: String?
  let county_name: String?
}
