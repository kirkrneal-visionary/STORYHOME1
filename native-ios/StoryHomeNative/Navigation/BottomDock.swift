import SwiftUI

/// Floating smoked-glass dock — visual language from web `GlobalNav` / `.story-bottom-dock`.
/// Pro: Home / Pro / Archie / Profile. Consumer: Home / Suites / Search / Profile.
struct BottomDock: View {
  @Environment(AuthSessionStore.self) private var auth
  @Environment(AppNavigation.self) private var nav

  var body: some View {
    HStack(spacing: 0) {
      dockCell(.home, label: "Home", systemImage: "house")
      if auth.mayUseStoryProChrome {
        dockCell(.pro, label: "Pro", systemImage: "briefcase")
        dockCell(.archie, label: "Archie", mark: true)
      } else {
        dockCell(.suites, label: "Suites", systemImage: "bookmark")
        dockCell(.marketplace, label: "Search", systemImage: "magnifyingglass")
      }
      dockCell(.profile, label: "Profile", systemImage: "person")
    }
    .padding(.horizontal, 5)
    .padding(.vertical, 4)
    .frame(minHeight: 54)
    .background {
      dockPlate
    }
    .accessibilityElement(children: .contain)
  }

  private var dockPlate: some View {
    RoundedRectangle(cornerRadius: StoryHomeRadius.dock, style: .continuous)
      .fill(.ultraThinMaterial)
      .overlay {
        RoundedRectangle(cornerRadius: StoryHomeRadius.dock, style: .continuous)
          .fill(StoryHomeColors.dockGlass)
      }
      .overlay {
        RoundedRectangle(cornerRadius: StoryHomeRadius.dock, style: .continuous)
          .fill(
            LinearGradient(
              colors: [
                StoryHomeColors.paper.opacity(0.08),
                .clear,
              ],
              startPoint: .top,
              endPoint: UnitPoint(x: 0.5, y: 0.38)
            )
          )
          .background {
            RoundedRectangle(cornerRadius: StoryHomeRadius.dock, style: .continuous)
              .fill(StoryHomeColors.dockPlate)
          }
          .allowsHitTesting(false)
      }
      .overlay(alignment: .top) {
        Capsule()
          .fill(StoryHomeColors.dockRim)
          .frame(height: 1)
          .padding(.horizontal, 14)
          .padding(.top, 0.5)
          .allowsHitTesting(false)
      }
      .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.dock, style: .continuous))
  }

  private func dockCell(
    _ id: PrimaryTab,
    label: String,
    systemImage: String? = nil,
    mark: Bool = false
  ) -> some View {
    let active = isActive(id)
    return Button {
      if id == .archie {
        nav.openArchie(.research)
      } else {
        nav.tab = id
      }
    } label: {
      VStack(spacing: 2) {
        Group {
          if mark {
            ArchieMarkView(size: 20)
          } else if let systemImage {
            Image(systemName: systemImage)
              .font(.system(size: 18, weight: .semibold))
              .foregroundStyle(active ? StoryHomeColors.gold : StoryHomeColors.muted)
          }
        }
        .frame(height: 20)

        Text(label)
          .font(StoryHomeType.dockLabel)
          .tracking(0.3)
          .foregroundStyle(active ? StoryHomeColors.ink : StoryHomeColors.muted)
      }
      .frame(maxWidth: .infinity)
      .padding(.vertical, 8)
      .background {
        if active {
          Capsule(style: .continuous)
            .fill(StoryHomeColors.navy)
            .overlay {
              Capsule(style: .continuous)
                .stroke(StoryHomeColors.dockActiveRing, lineWidth: 1)
            }
            .padding(3)
        }
      }
    }
    .buttonStyle(.plain)
    .accessibilityLabel(label)
    .accessibilityAddTraits(active ? .isSelected : [])
  }

  private func isActive(_ id: PrimaryTab) -> Bool {
    if id == .home { return nav.tab == .home }
    if id == .profile { return nav.tab == .profile }
    if id == .pro { return nav.tab == .pro }
    if id == .archie { return nav.tab == .archie }
    if id == .suites { return nav.tab == .suites }
    if id == .marketplace { return nav.tab == .marketplace }
    return nav.tab == id
  }
}
