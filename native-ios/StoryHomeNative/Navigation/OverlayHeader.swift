import SwiftUI

/// Overlay header — avatar left, STORY HOME wordmark center (web `GlobalNav`).
struct OverlayHeader: View {
  @Environment(AuthSessionStore.self) private var auth
  var openDrawer: () -> Void
  var clear: Bool = false

  var body: some View {
    HStack {
      Button(action: openDrawer) {
        StoryInitialsAvatar(initials: auth.initials, size: 32)
      }
      .buttonStyle(.plain)
      .accessibilityLabel("Open account menu")

      Spacer(minLength: 0)

      StoryWordmark(size: 18, showTagline: false)
        .accessibilityLabel("Story Home — Every home has a story")

      Spacer(minLength: 0)

      Color.clear.frame(width: 32, height: 32)
    }
    .padding(.horizontal, 16)
    .padding(.top, 8)
    .padding(.bottom, 6)
    .background {
      if !clear {
        StoryHomeColors.env0.opacity(0.35)
          .ignoresSafeArea(edges: .top)
      }
    }
  }
}
