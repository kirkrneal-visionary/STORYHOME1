import SwiftUI

/// Story Pro dock tab — web `/portal` tools + My Listings from the same `listings` table.
/// Archie stays on the Archie dock. No billing. No invented CRM.
struct ProWorkspaceView: View {
  @Environment(AuthSessionStore.self) private var auth
  @Environment(AppNavigation.self) private var nav
  @Environment(ListingCatalog.self) private var catalog
  var openDrawer: () -> Void

  var body: some View {
    NavigationStack {
      ZStack(alignment: .top) {
        StoryAtmosphereBackground()
        VStack(spacing: 0) {
          OverlayHeader(openDrawer: openDrawer)
          ScrollView {
            VStack(alignment: .leading, spacing: 22) {
              Text("Story Pro")
                .font(StoryHomeType.pageTitle)
                .foregroundStyle(StoryHomeColors.paper)

              Text("Your workspace on this login. Research tools live in Archie — same accounts and gates as the website.")
                .font(StoryHomeType.meta)
                .foregroundStyle(StoryHomeColors.muted)

              HStack(spacing: 10) {
                proChip("Archie Research", systemImage: "map") {
                  nav.openArchie(.research)
                }
                proChip("Market Study", systemImage: "folder") {
                  nav.openArchie(.marketStudy)
                }
                proChip("Prospect", systemImage: "bookmark") {
                  nav.openArchie(.prospect)
                }
              }

              myListings
            }
            .padding(.horizontal, 16)
            .padding(.top, 8)
            .padding(.bottom, 120)
          }
        }
      }
      .task { await catalog.loadIfNeeded(client: auth.supabaseClient) }
    }
  }

  private var myListings: some View {
    let mine = auth.userId.map { catalog.mine(agentId: $0) } ?? []
    return VStack(alignment: .leading, spacing: 12) {
      Text("MY LISTINGS")
        .font(StoryHomeType.monoSection)
        .tracking(1.2)
        .foregroundStyle(StoryHomeColors.gold)

      if catalog.loading && catalog.listings.isEmpty {
        ProgressView().tint(StoryHomeColors.gold)
      } else if mine.isEmpty {
        Text("No listings on this login yet. New listings are created in Story Pro on the website.")
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.muted)
      } else {
        ForEach(mine) { listing in
          NavigationLink {
            ListingDetailView(listing: listing)
          } label: {
            ListingCardView(listing: listing, dense: true)
          }
          .buttonStyle(.plain)
        }
      }
    }
  }

  private func proChip(_ title: String, systemImage: String, action: @escaping () -> Void) -> some View {
    Button(action: action) {
      VStack(spacing: 6) {
        Image(systemName: systemImage)
          .font(.system(size: 16, weight: .semibold))
        Text(title)
          .font(StoryHomeType.caption)
          .multilineTextAlignment(.center)
      }
      .foregroundStyle(StoryHomeColors.gold)
      .frame(maxWidth: .infinity)
      .padding(.vertical, 12)
      .background(StoryHomeColors.navy.opacity(0.85))
      .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
    }
    .buttonStyle(.plain)
  }
}
