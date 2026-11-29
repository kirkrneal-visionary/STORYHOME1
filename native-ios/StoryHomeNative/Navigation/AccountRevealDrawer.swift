import SwiftUI

/// Unified left reveal — profile, Home, role-gated destinations, settings/support.
/// Mirrors web `AccountRevealMenu` chrome; does not invent product features.
struct AccountRevealDrawer: View {
  @Environment(AuthSessionStore.self) private var auth
  let activeTab: PrimaryTab
  let activeArchie: ArchieModule
  let onClose: () -> Void
  let onSelectHome: () -> Void
  let onSelectMarketplace: () -> Void
  let onSelectPro: () -> Void
  let onSelectSuites: () -> Void
  let onSelectMyHome: () -> Void
  let onSelectProfile: () -> Void
  let onSelectArchie: (ArchieModule) -> Void
  let onSignOut: () -> Void

  @State private var showContact = false

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      ScrollView {
        VStack(alignment: .leading, spacing: 0) {
          identityHeader
            .padding(.top, 12)
            .padding(.bottom, 20)

          VStack(spacing: 2) {
            drawerRow(
              "Home",
              systemImage: "house",
              active: activeTab == .home,
              action: onSelectHome
            )
            drawerRow(
              "Marketplace",
              systemImage: "magnifyingglass",
              active: activeTab == .marketplace,
              action: onSelectMarketplace
            )
            if auth.mayUseStoryProChrome {
              drawerRow(
                "Story Pro",
                systemImage: "briefcase",
                active: activeTab == .pro,
                action: onSelectPro
              )
            } else {
              drawerRow(
                "My Home",
                systemImage: "house.fill",
                active: activeTab == .myHome,
                action: onSelectMyHome
              )
              drawerRow(
                "Suites",
                systemImage: "bookmark",
                active: activeTab == .suites,
                action: onSelectSuites
              )
            }
          }

          if auth.mayUseStoryProChrome {
            goldHairline
              .padding(.vertical, 16)

            Text(StoryHomeBrand.intelligence.uppercased())
              .font(StoryHomeType.monoSection)
              .tracking(1.4)
              .foregroundStyle(StoryHomeColors.gold)
              .padding(.horizontal, 8)
              .padding(.bottom, 8)

            VStack(spacing: 2) {
              drawerRow(
                "Archie Research",
                mark: true,
                active: activeTab == .archie && activeArchie == .research,
                action: { onSelectArchie(.research) }
              )
              drawerRow(
                "Market Study",
                systemImage: "folder",
                active: activeTab == .archie && activeArchie == .marketStudy,
                indented: true,
                action: { onSelectArchie(.marketStudy) }
              )
              drawerRow(
                "Prospect",
                systemImage: "bookmark",
                active: activeTab == .archie && activeArchie == .prospect,
                indented: true,
                action: { onSelectArchie(.prospect) }
              )
            }
          }
        }
        .padding(.horizontal, 16)
        .padding(.bottom, 24)
      }

      VStack(spacing: 2) {
        drawerRow("Settings", systemImage: "gearshape", action: onSelectProfile)
        drawerRow("Contact", systemImage: "envelope") {
          showContact = true
        }
        drawerRow(
          "Sign out",
          systemImage: "rectangle.portrait.and.arrow.right",
          action: onSignOut
        )
      }
      .padding(.horizontal, 16)
      .padding(.bottom, 36)
      .padding(.top, 8)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    .background(StoryHomeColors.env1)
    .safeAreaPadding(.top, 8)
    .sheet(isPresented: $showContact) {
      ContactView()
        .presentationDetents([.medium])
        .presentationBackground(StoryHomeColors.env1)
    }
  }

  private var identityHeader: some View {
    Button(action: onSelectProfile) {
      HStack(alignment: .center, spacing: 12) {
        StoryInitialsAvatar(initials: auth.initials, size: 56)
        VStack(alignment: .leading, spacing: 4) {
          Text(auth.displayName)
            .font(.system(size: 17, weight: .bold))
            .foregroundStyle(StoryHomeColors.ink)
            .lineLimit(1)
          Text(auth.accountKindLabel.uppercased())
            .font(StoryHomeType.monoMeta)
            .tracking(0.6)
            .foregroundStyle(StoryHomeColors.muted)
        }
        Spacer(minLength: 0)
      }
      .padding(.vertical, 4)
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
  }

  private var goldHairline: some View {
    Rectangle()
      .fill(StoryHomeColors.goldDivider)
      .frame(height: 1)
      .frame(maxWidth: .infinity)
  }

  private func drawerRow(
    _ title: String,
    systemImage: String? = nil,
    mark: Bool = false,
    active: Bool = false,
    indented: Bool = false,
    action: @escaping () -> Void
  ) -> some View {
    Button(action: action) {
      HStack(spacing: 12) {
        if mark {
          ArchieMarkView(size: 36, roundedSquare: true)
        } else if let systemImage {
          Image(systemName: systemImage)
            .font(.system(size: 18, weight: .medium))
            .frame(width: 22, height: 22)
            .opacity(0.8)
        }
        Text(title)
          .font(StoryHomeType.uiSemibold)
        Spacer(minLength: 0)
      }
      .foregroundStyle(active ? StoryHomeColors.gold : StoryHomeColors.brandWord)
      .padding(.horizontal, 8)
      .padding(.leading, indented ? 8 : 0)
      .padding(.vertical, 10)
      .frame(minHeight: 44)
      .background {
        if active {
          RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous)
            .fill(StoryHomeColors.goldWash)
        }
      }
      .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
  }
}
