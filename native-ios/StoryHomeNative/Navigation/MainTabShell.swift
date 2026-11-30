import SwiftUI

enum PrimaryTab: Hashable {
  case home
  case marketplace
  case suites
  case myHome
  case pro
  case archie
  case profile
}

/// Viewport-anchored dock + independently preserved tab state.
/// The whole surface (content + dock) slides when the account drawer opens —
/// same contract as web `AccountRevealShell`.
struct MainTabShell: View {
  @Environment(AuthSessionStore.self) private var auth
  @State private var nav = AppNavigation()
  @State private var catalog = ListingCatalog()

  private let drawerWidthFraction: CGFloat = 0.8

  /// Live Research needs a true edge-to-edge stage so the map covers env0 in the
  /// status-bar and home-indicator bands. Other tabs keep the safe-area shell.
  private var researchFullBleed: Bool {
    nav.tab == .archie && nav.archieModule == .research
  }

  var body: some View {
    GeometryReader { geo in
      let width = geo.size.width
      let height = geo.size.height
      let revealX = nav.drawerProgress * width * drawerWidthFraction
      let open = nav.drawerProgress > 0.02

      ZStack(alignment: .leading) {
        // Visual drawer under the sliding surface (hits handled by the overlay when open).
        AccountRevealDrawer(
          activeTab: nav.tab,
          activeArchie: nav.archieModule,
          onClose: { closeDrawer() },
          onSelectHome: { selectFromDrawer { nav.openHome() } },
          onSelectMarketplace: { selectFromDrawer { nav.openMarketplace() } },
          onSelectPro: { selectFromDrawer { nav.openPro() } },
          onSelectSuites: { selectFromDrawer { nav.openSuites() } },
          onSelectMyHome: { selectFromDrawer { nav.openMyHome() } },
          onSelectProfile: { selectFromDrawer { nav.openProfile() } },
          onSelectArchie: { module in selectFromDrawer { nav.openArchie(module) } },
          onSignOut: {
            Task { await auth.signOut() }
          }
        )
        .frame(width: width * drawerWidthFraction)
        .opacity(nav.drawerProgress > 0.001 ? 1 : 0)
        .allowsHitTesting(false)
        .accessibilityHidden(true)

        // Root letterbox fix: when Research is live and the drawer is closed,
        // do not clip the map into a safe-area-inset rect (env0 bands).
        // Keep reveal rounding/clip only while the drawer is open.
        slidingMainSurface(width: width, height: height, open: open)
          .offset(x: revealX)
          // MapLibre UIViewRepresentable steals taps in the reveal strip unless
          // the sliding surface stops hit-testing while the drawer is open.
          .allowsHitTesting(!open)

        if open {
          // Dimmed strip over the slid surface — closes drawer; does not cover menu.
          Color.black.opacity(0.22 * Double(nav.drawerProgress))
            .frame(width: width, height: height)
            .clipShape(
              RoundedRectangle(
                cornerRadius: StoryHomeRadius.reveal,
                style: .continuous
              )
            )
            .offset(x: revealX)
            .allowsHitTesting(nav.drawerProgress > 0.15)
            .onTapGesture { closeDrawer() }
            .accessibilityHidden(true)

          // Hit-test layer on top of MapLibre for the drawer width only.
          AccountRevealDrawer(
            activeTab: nav.tab,
            activeArchie: nav.archieModule,
            onClose: { closeDrawer() },
            onSelectHome: { selectFromDrawer { nav.openHome() } },
            onSelectMarketplace: { selectFromDrawer { nav.openMarketplace() } },
            onSelectPro: { selectFromDrawer { nav.openPro() } },
            onSelectSuites: { selectFromDrawer { nav.openSuites() } },
            onSelectMyHome: { selectFromDrawer { nav.openMyHome() } },
            onSelectProfile: { selectFromDrawer { nav.openProfile() } },
            onSelectArchie: { module in selectFromDrawer { nav.openArchie(module) } },
            onSignOut: {
              Task { await auth.signOut() }
            }
          )
          .frame(width: width * drawerWidthFraction, height: height)
        }
      }
      .background(StoryHomeColors.env0)
      // Keep edge drag on the shell so close-drag still works while map hits are off.
      .gesture(edgeOpenGesture(width: width))
    }
    // Research: GeometryReader is the full screen (map covers status + home indicator).
    // Other tabs: respect safe-area edges; still ignore keyboard.
    .modifier(MainTabShellSafeArea(fullBleed: researchFullBleed))
    .environment(nav)
    .environment(catalog)
    .onAppear { nav.isPro = auth.mayUseStoryProChrome }
    .onChange(of: auth.mayUseStoryProChrome) { _, isPro in
      nav.isPro = isPro
      if !isPro, nav.tab == .pro || nav.tab == .archie {
        nav.tab = .home
      }
    }
  }

  @ViewBuilder
  private func slidingMainSurface(width: CGFloat, height: CGFloat, open: Bool) -> some View {
    if open {
      mainSurface
        .frame(width: width, height: height)
        .clipShape(
          RoundedRectangle(
            cornerRadius: StoryHomeRadius.reveal,
            style: .continuous
          )
        )
    } else {
      // No clipShape while closed — even radius-0 clips to the frame and was
      // cropping Research into the inset stage when the shell was not full-bleed.
      mainSurface
        .frame(width: width, height: height)
    }
  }

  private var mainSurface: some View {
    ZStack(alignment: .bottom) {
      Group {
        switch nav.tab {
        case .home:
          HomeView(openDrawer: { openDrawer() })
        case .marketplace:
          MarketplaceView(openDrawer: { openDrawer() })
        case .suites:
          SuitesListView(openDrawer: { openDrawer() })
        case .myHome:
          MyHomeListView(openDrawer: { openDrawer() })
        case .pro:
          ProWorkspaceView(openDrawer: { openDrawer() })
        case .archie:
          // Shell full-bleed on Research owns edge expansion; Journey still
          // ignores safe area on the map subtree for nested chrome pads.
          ArchieJourneyView(openDrawer: { openDrawer() })
        case .profile:
          ProfileView(openDrawer: { openDrawer() })
        }
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity)

      if nav.showsBottomDock {
        BottomDock()
          .padding(.horizontal, 12)
          .padding(.bottom, 8)
          .safeAreaPadding(.bottom, 2)
      }
    }
    .background(StoryHomeColors.env0)
  }

  private func openDrawer() {
    // Dismiss Research desk/sheet before reveal so system sheets cannot cover Home.
    nav.dismissResearchChrome()
    withAnimation(.spring(response: 0.3, dampingFraction: 0.86)) {
      nav.drawerProgress = 1
    }
    UIImpactFeedbackGenerator(style: .soft).impactOccurred()
  }

  private func closeDrawer() {
    withAnimation(.spring(response: 0.3, dampingFraction: 0.86)) {
      nav.drawerProgress = 0
    }
  }

  /// Destination first, then close — avoids racing sheet dismiss with a dead Home tap.
  private func selectFromDrawer(_ action: () -> Void) {
    action()
    // Let researchChromeEpoch clear the desk sheet before the surface slides closed.
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) {
      closeDrawer()
    }
  }

  private func edgeOpenGesture(width: CGFloat) -> some Gesture {
    DragGesture(minimumDistance: 12, coordinateSpace: .local)
      .onChanged { value in
        let startX = value.startLocation.x
        let canOpen = nav.drawerProgress > 0.05 || startX <= width * 0.33
        guard canOpen else { return }
        let base = nav.drawerProgress * width * drawerWidthFraction
        let next = (base + max(0, value.translation.width)) / (width * drawerWidthFraction)
        nav.drawerProgress = min(1, max(0, next))
      }
      .onEnded { value in
        let projected =
          nav.drawerProgress
          + (value.predictedEndTranslation.width / (width * drawerWidthFraction))
        if projected > 0.45 {
          openDrawer()
        } else {
          closeDrawer()
        }
      }
  }
}

/// Research map stage expands under status bar + home indicator; other tabs stay inset.
private struct MainTabShellSafeArea: ViewModifier {
  let fullBleed: Bool

  func body(content: Content) -> some View {
    if fullBleed {
      content.ignoresSafeArea()
    } else {
      content.ignoresSafeArea(.keyboard)
    }
  }
}
