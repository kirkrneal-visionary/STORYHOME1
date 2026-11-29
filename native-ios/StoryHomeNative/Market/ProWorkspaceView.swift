import SwiftUI

/// Story Pro dock tab — mirrors web `/portal` tabs with real backends.
/// Archie stays on the Archie dock. No billing. No office-from-TREC. No seller scores.
struct ProWorkspaceView: View {
  @Environment(AuthSessionStore.self) private var auth
  @Environment(AppNavigation.self) private var nav
  @Environment(ListingCatalog.self) private var catalog
  var openDrawer: () -> Void

  @State private var tab: ProTab = .tools

  enum ProTab: String, CaseIterable, Identifiable {
    case tools, listings, buyers, sellers, clientHomes, community, network, office
    var id: String { rawValue }

    var label: String {
      switch self {
      case .tools: return "Tools"
      case .listings: return "Listings"
      case .buyers: return "Buyers"
      case .sellers: return "Sellers"
      case .clientHomes: return "Client Homes"
      case .community: return "Community"
      case .network: return "Network"
      case .office: return "Office"
      }
    }
  }

  var body: some View {
    NavigationStack {
      ZStack(alignment: .top) {
        StoryAtmosphereBackground()
        VStack(spacing: 0) {
          OverlayHeader(openDrawer: openDrawer)
          ScrollView {
            VStack(alignment: .leading, spacing: 18) {
              Text("Story Pro")
                .font(StoryHomeType.pageTitle)
                .foregroundStyle(StoryHomeColors.paper)

              Text("Workspace on this login. Research lives in Archie — same accounts and gates as the website.")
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

              tabChips

              Group {
                switch tab {
                case .tools:
                  ProToolsPanel()
                case .listings:
                  ProListingsPanel()
                case .buyers:
                  ProBuyersPanel()
                case .sellers:
                  ProSellersPanel()
                case .clientHomes:
                  ProClientHomesPanel()
                case .community:
                  ProCommunityPanel()
                case .network:
                  ProNetworkPanel()
                case .office:
                  ProOfficePanel()
                }
              }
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

  private var tabChips: some View {
    ScrollView(.horizontal, showsIndicators: false) {
      HStack(spacing: 8) {
        ForEach(ProTab.allCases) { item in
          Button {
            tab = item
          } label: {
            Text(item.label)
              .font(StoryHomeType.monoMeta)
              .foregroundStyle(
                tab == item ? StoryHomeColors.gold : StoryHomeColors.paper.opacity(0.75)
              )
              .padding(.horizontal, 10)
              .frame(minHeight: 36)
              .background(tab == item ? StoryHomeColors.navy : StoryHomeColors.env2.opacity(0.85))
              .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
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
