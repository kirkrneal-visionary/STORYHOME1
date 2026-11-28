import SwiftUI

enum PrimaryTab: Hashable {
  case home
  case marketplace
  case archie
  case profile
}

/// Viewport-anchored dock + independently preserved tab state.
/// The whole surface (content + dock) slides when the account drawer opens.
struct MainTabShell: View {
  @Environment(AuthSessionStore.self) private var auth
  @State private var tab: PrimaryTab = .archie
  @State private var drawerProgress: CGFloat = 0
  @State private var drawerDragging = false

  private let drawerWidthFraction: CGFloat = 0.8

  var body: some View {
    GeometryReader { geo in
      let width = geo.size.width
      let revealX = drawerProgress * width * drawerWidthFraction

      ZStack(alignment: .leading) {
        AccountRevealDrawer(
          onClose: { closeDrawer() },
          onSelectHome: {
            tab = .home
            closeDrawer()
          },
          onSignOut: {
            Task { await auth.signOut() }
          }
        )
        .frame(width: width * drawerWidthFraction)

        mainSurface
          .frame(width: width, height: geo.size.height)
          .clipShape(
            RoundedRectangle(
              cornerRadius: drawerProgress > 0.02 ? 18 : 0,
              style: .continuous
            )
          )
          .offset(x: revealX)
          .overlay {
            if drawerProgress > 0.02 {
              Color.black.opacity(0.18 * Double(drawerProgress))
                .allowsHitTesting(drawerProgress > 0.4)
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
          PlaceholderTab(title: "Home", note: "Marketplace home — web parity later")
        case .marketplace:
          PlaceholderTab(title: "Marketplace", note: "Listings — web parity later")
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
    }
    .background(StoryHomeColors.env0)
  }

  private func openDrawer() {
    withAnimation(.spring(response: 0.32, dampingFraction: 0.86)) {
      drawerProgress = 1
    }
    UIImpactFeedbackGenerator(style: .soft).impactOccurred()
  }

  private func closeDrawer() {
    withAnimation(.spring(response: 0.32, dampingFraction: 0.86)) {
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
        drawerDragging = true
        let dx = max(0, value.translation.width)
        drawerProgress = min(1, max(0, (drawerProgress * width * drawerWidthFraction + dx) / (width * drawerWidthFraction)))
      }
      .onEnded { value in
        drawerDragging = false
        let projected = drawerProgress + (value.predictedEndTranslation.width / (width * drawerWidthFraction))
        if projected > 0.45 {
          openDrawer()
        } else {
          closeDrawer()
        }
      }
  }
}

private struct PlaceholderTab: View {
  let title: String
  let note: String

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 12) {
        Text(title)
          .font(.title2.weight(.semibold))
          .foregroundStyle(StoryHomeColors.paper)
        Text(note)
          .foregroundStyle(StoryHomeColors.paper.opacity(0.6))
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(.horizontal, 20)
      .padding(.top, 72)
      .padding(.bottom, 120)
    }
  }
}

private struct ProfileTab: View {
  @Environment(AuthSessionStore.self) private var auth
  let openDrawer: () -> Void

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 16) {
        HStack {
          Text("Profile")
            .font(.title2.weight(.semibold))
            .foregroundStyle(StoryHomeColors.paper)
          Spacer()
          Button("Menu", action: openDrawer)
            .foregroundStyle(StoryHomeColors.gold)
        }
        Text(auth.email ?? "Signed in")
          .foregroundStyle(StoryHomeColors.paper.opacity(0.7))
        if let purpose = auth.profilePurpose {
          Text("Purpose: \(purpose)")
            .font(.footnote)
            .foregroundStyle(StoryHomeColors.paper.opacity(0.5))
        }
        Button("Sign out") {
          Task { await auth.signOut() }
        }
        .foregroundStyle(StoryHomeColors.gold)
      }
      .padding(.horizontal, 20)
      .padding(.top, 72)
      .padding(.bottom, 120)
    }
  }
}
