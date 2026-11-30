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

  var body: some View {
    GeometryReader { geo in
      let width = geo.size.width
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

        mainSurface
          .frame(width: width, height: geo.size.height)
          .clipShape(
            RoundedRectangle(
              cornerRadius: open ? StoryHomeRadius.reveal : 0,
              style: .continuous
            )
          )
          .offset(x: revealX)
          // MapLibre UIViewRepresentable steals taps in the reveal strip unless
          // the sliding surface stops hit-testing while the drawer is open.
          .allowsHitTesting(!open)

        if open {
          // Dimmed strip over the slid surface — closes drawer; does not cover menu.
          Color.black.opacity(0.22 * Double(nav.drawerProgress))
            .frame(width: width, height: geo.size.height)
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
          .frame(width: width * drawerWidthFraction, height: geo.size.height)
        }
      }
      .background(StoryHomeColors.env0)
      // Keep edge drag on the shell so close-drag still works while map hits are off.
      .gesture(edgeOpenGesture(width: width))
    }
    .ignoresSafeArea(.keyboard)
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
          // Live Research map must reach screen edges (no env0 footer band).
          // Market Study / Prospect keep the normal safe-area shell.
          Group {
            if nav.archieModule == .research {
              ArchieJourneyView(openDrawer: { openDrawer() })
                .ignoresSafeArea()
            } else {
              ArchieJourneyView(openDrawer: { openDrawer() })
            }
          }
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
