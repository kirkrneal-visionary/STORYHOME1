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
        AccountRevealDrawer(
          activeTab: nav.tab,
          activeArchie: nav.archieModule,
          onClose: { closeDrawer() },
          onSelectHome: {
            nav.openHome()
            closeDrawer()
          },
          onSelectMarketplace: {
            nav.openMarketplace()
            closeDrawer()
          },
          onSelectPro: {
            nav.openPro()
            closeDrawer()
          },
          onSelectSuites: {
            nav.openSuites()
            closeDrawer()
          },
          onSelectMyHome: {
            nav.openMyHome()
            closeDrawer()
          },
          onSelectProfile: {
            nav.openProfile()
            closeDrawer()
          },
          onSelectArchie: { module in
            nav.openArchie(module)
            closeDrawer()
          },
          onSignOut: {
            Task { await auth.signOut() }
          }
        )
        .frame(width: width * drawerWidthFraction)
        .opacity(nav.drawerProgress > 0.001 ? 1 : 0)
        .accessibilityHidden(nav.drawerProgress <= 0.001)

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
              Color.black.opacity(0.22 * Double(nav.drawerProgress))
                .clipShape(
                  RoundedRectangle(
                    cornerRadius: StoryHomeRadius.reveal,
                    style: .continuous
                  )
                )
                .allowsHitTesting(nav.drawerProgress > 0.15)
                .onTapGesture { closeDrawer() }
            }
          }
          .gesture(edgeOpenGesture(width: width))
      }
      .background(StoryHomeColors.env0)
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
