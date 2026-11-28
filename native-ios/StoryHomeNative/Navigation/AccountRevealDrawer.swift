import SwiftUI

/// Unified left reveal — profile, Home, role-gated destinations, settings/support.
/// Does not invent features; mirrors the web account reveal destinations at a high level.
struct AccountRevealDrawer: View {
  @Environment(AuthSessionStore.self) private var auth
  let onClose: () -> Void
  let onSelectHome: () -> Void
  let onSignOut: () -> Void

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      VStack(alignment: .leading, spacing: 6) {
        HStack(spacing: 0) {
          Text(StoryHomeBrand.wordmarkStory)
            .foregroundStyle(StoryHomeColors.paper)
          Text(StoryHomeBrand.wordmarkHome)
            .foregroundStyle(StoryHomeColors.gold)
        }
        .font(.title3.weight(.bold))

        Text(auth.email ?? "Account")
          .font(.footnote)
          .foregroundStyle(StoryHomeColors.paper.opacity(0.65))
          .lineLimit(1)
      }
      .padding(.horizontal, 20)
      .padding(.top, 64)
      .padding(.bottom, 24)

      drawerRow("Home", systemImage: "house", action: onSelectHome)

      if auth.mayUseStoryProChrome {
        drawerRow("Archie Research", systemImage: "sparkle.magnifyingglass") {
          onClose()
        }
        drawerRow("Market Study", systemImage: "folder") {
          onClose()
        }
      }

      Spacer()

      drawerRow("Settings", systemImage: "gearshape") { onClose() }
      drawerRow("Sign out", systemImage: "rectangle.portrait.and.arrow.right", action: onSignOut)
        .padding(.bottom, 36)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    .background(StoryHomeColors.env1)
  }

  private func drawerRow(
    _ title: String,
    systemImage: String,
    action: @escaping () -> Void
  ) -> some View {
    Button(action: action) {
      HStack(spacing: 14) {
        Image(systemName: systemImage)
          .frame(width: 22)
        Text(title)
        Spacer()
      }
      .foregroundStyle(StoryHomeColors.paper)
      .padding(.horizontal, 20)
      .padding(.vertical, 14)
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
  }
}
