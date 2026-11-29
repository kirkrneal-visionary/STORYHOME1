import SwiftUI

enum PrimaryTab: Hashable {
  case home
  case marketplace
  case archie
  case profile
}

/// Viewport-anchored dock + independently preserved tab state.
/// The whole surface (content + dock) slides when the account drawer opens —
/// same contract as web `AccountRevealShell`.
struct MainTabShell: View {
  @Environment(AuthSessionStore.self) private var auth
  @State private var tab: PrimaryTab = .archie
  @State private var drawerProgress: CGFloat = 0

  private let drawerWidthFraction: CGFloat = 0.8

  var body: some View {
    GeometryReader { geo in
      let width = geo.size.width
      let revealX = drawerProgress * width * drawerWidthFraction
      let open = drawerProgress > 0.02

      ZStack(alignment: .leading) {
        AccountRevealDrawer(
          activeTab: tab,
          onClose: { closeDrawer() },
          onSelectHome: {
            tab = .home
            closeDrawer()
          },
          onSelectArchie: {
            tab = .archie
            closeDrawer()
          },
          onSelectProfile: {
            tab = .profile
            closeDrawer()
          },
          onSignOut: {
            Task { await auth.signOut() }
          }
        )
        .frame(width: width * drawerWidthFraction)
        .opacity(drawerProgress > 0.001 ? 1 : 0)
        .accessibilityHidden(drawerProgress <= 0.001)

        mainSurface
          .frame(width: width, height: geo.size.height)
          .clipShape(
            RoundedRectangle(
              cornerRadius: open ? StoryHomeRadius.reveal : 0,
              style: .continuous
            )
          )
          .offset(x: revealX)
          .overlay {
            if open {
              Color.black.opacity(0.22 * Double(drawerProgress))
                .clipShape(
                  RoundedRectangle(
                    cornerRadius: StoryHomeRadius.reveal,
                    style: .continuous
                  )
                )
                .allowsHitTesting(drawerProgress > 0.15)
                .onTapGesture { closeDrawer() }
            }
          }
          .gesture(edgeOpenGesture(width: width))
      }
      .background(StoryHomeColors.env0)
    }
    .ignoresSafeArea(.keyboard)
  }

  private var mainSurface: some View {
    ZStack(alignment: .bottom) {
      // Content scrolls behind the dock.
      Group {
        switch tab {
        case .home:
          HomePlaceholderTab(openDrawer: { openDrawer() })
        case .marketplace:
          MarketPlaceholderTab(
            isPro: auth.mayUseStoryProChrome,
            openDrawer: { openDrawer() }
          )
        case .archie:
          ArchieJourneyView(openDrawer: { openDrawer() })
        case .profile:
          ProfileTab(openDrawer: { openDrawer() })
        }
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity)

      BottomDock(tab: $tab)
        .padding(.horizontal, 12)
        .padding(.bottom, 8)
        .safeAreaPadding(.bottom, 2)
    }
    .background(StoryHomeColors.env0)
  }

  private func openDrawer() {
    withAnimation(.spring(response: 0.3, dampingFraction: 0.86)) {
      drawerProgress = 1
    }
    UIImpactFeedbackGenerator(style: .soft).impactOccurred()
  }

  private func closeDrawer() {
    withAnimation(.spring(response: 0.3, dampingFraction: 0.86)) {
      drawerProgress = 0
    }
  }

  private func edgeOpenGesture(width: CGFloat) -> some Gesture {
    DragGesture(minimumDistance: 12, coordinateSpace: .local)
      .onChanged { value in
        let startX = value.startLocation.x
        // Leftmost ~33% starts open (matches web reveal contract).
        let canOpen = drawerProgress > 0.05 || startX <= width * 0.33
        guard canOpen else { return }
        let base = drawerProgress * width * drawerWidthFraction
        let next = (base + max(0, value.translation.width)) / (width * drawerWidthFraction)
        drawerProgress = min(1, max(0, next))
      }
      .onEnded { value in
        let projected =
          drawerProgress
          + (value.predictedEndTranslation.width / (width * drawerWidthFraction))
        if projected > 0.45 {
          openDrawer()
        } else {
          closeDrawer()
        }
      }
  }
}

// MARK: - Placeholder destinations (branded, not product parity)

private struct HomePlaceholderTab: View {
  @Environment(AuthSessionStore.self) private var auth
  let openDrawer: () -> Void

  var body: some View {
    ZStack(alignment: .top) {
      StoryAtmosphereBackground()

      ScrollView {
        VStack(alignment: .leading, spacing: 28) {
          HStack {
            Button(action: openDrawer) {
              StoryInitialsAvatar(
                initials: auth.initials,
                size: 32
              )
            }
            .buttonStyle(.plain)
            Spacer()
          }

          VStack(alignment: .leading, spacing: 10) {
            StoryWordmark(size: 28, showTagline: true)
            Text("East Texas homes and county stories — native marketplace lands after Archie Research is solid.")
              .font(StoryHomeType.prose)
              .foregroundStyle(StoryHomeColors.muted)
              .fixedSize(horizontal: false, vertical: true)
          }

          VStack(alignment: .leading, spacing: 14) {
            placeholderCue(
              title: "Browse the market",
              detail: "Listings and search stay on the live site for now."
            )
            placeholderCue(
              title: "County Stories",
              detail: "Composer and public publish stay gated — same as the website."
            )
            placeholderCue(
              title: "Archie’s Intelligence",
              detail: "Open the Archie tab for map research and Market Study."
            )
          }
        }
        .padding(.horizontal, 20)
        .padding(.top, 56)
        .padding(.bottom, 120)
      }
    }
  }

  private func placeholderCue(title: String, detail: String) -> some View {
    VStack(alignment: .leading, spacing: 6) {
      Text(title)
        .font(StoryHomeType.cardTitle)
        .foregroundStyle(StoryHomeColors.paper)
      Text(detail)
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.muted)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(.vertical, 4)
  }
}

private struct MarketPlaceholderTab: View {
  let isPro: Bool
  let openDrawer: () -> Void

  var body: some View {
    ZStack(alignment: .top) {
      StoryAtmosphereBackground()

      ScrollView {
        VStack(alignment: .leading, spacing: 24) {
          HStack {
            Button(action: openDrawer) {
              Image(systemName: "person.crop.circle")
                .font(.title2)
                .foregroundStyle(StoryHomeColors.paper)
            }
            .buttonStyle(.plain)
            Spacer()
          }

          Text(isPro ? "Story Pro" : "Marketplace")
            .font(StoryHomeType.pageTitle)
            .foregroundStyle(StoryHomeColors.paper)

          Text(
            isPro
              ? "Your Pro workspace chrome is here. Research tools live in Archie — same accounts and gates as the website."
              : "Search and Suites will mirror the live marketplace here. Until then, use Archie for parcel research."
          )
          .font(StoryHomeType.prose)
          .foregroundStyle(StoryHomeColors.muted)
          .fixedSize(horizontal: false, vertical: true)

          VStack(alignment: .leading, spacing: 12) {
            labelRow(isPro ? "Portal" : "Buy & rent", "Native screens later — no new backends in this pass.")
            labelRow(isPro ? "Network" : "Saved suites", "Preserved destinations; not empty product claims.")
          }
          .padding(.top, 8)
        }
        .padding(.horizontal, 20)
        .padding(.top, 56)
        .padding(.bottom, 120)
      }
    }
  }

  private func labelRow(_ title: String, _ detail: String) -> some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(title)
        .font(StoryHomeType.uiSemibold)
        .foregroundStyle(StoryHomeColors.gold)
      Text(detail)
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.muted)
    }
  }
}

private struct ProfileTab: View {
  @Environment(AuthSessionStore.self) private var auth
  let openDrawer: () -> Void

  var body: some View {
    ZStack(alignment: .top) {
      StoryAtmosphereBackground()

      ScrollView {
        VStack(alignment: .leading, spacing: 24) {
          HStack {
            Text("Profile")
              .font(StoryHomeType.pageTitle)
              .foregroundStyle(StoryHomeColors.paper)
            Spacer()
            Button(action: openDrawer) {
              Text("Menu")
                .font(StoryHomeType.control)
                .foregroundStyle(StoryHomeColors.gold)
            }
            .buttonStyle(.plain)
          }

          HStack(spacing: 14) {
            StoryInitialsAvatar(initials: auth.initials, size: 64)
            VStack(alignment: .leading, spacing: 6) {
              Text(auth.displayName)
                .font(.system(size: 18, weight: .bold))
                .foregroundStyle(StoryHomeColors.paper)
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

          VStack(alignment: .leading, spacing: 10) {
            Text("Same account as the website. Settings and recovery stay on the live site for this milestone.")
              .font(StoryHomeType.meta)
              .foregroundStyle(StoryHomeColors.muted)
            Button("Open account menu") {
              openDrawer()
            }
            .font(StoryHomeType.control)
            .foregroundStyle(StoryHomeColors.gold)

            Button("Sign out") {
              Task { await auth.signOut() }
            }
            .font(StoryHomeType.control)
            .foregroundStyle(StoryHomeColors.paper.opacity(0.75))
            .padding(.top, 8)
          }
        }
        .padding(.horizontal, 20)
        .padding(.top, 56)
        .padding(.bottom, 120)
      }
    }
  }
}
