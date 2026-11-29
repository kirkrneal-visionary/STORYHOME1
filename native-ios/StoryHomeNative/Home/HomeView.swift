import SwiftUI

/// Consumer homepage — hero, search, County Stories covers, featured listings.
/// Matches web `HomeSearchHero` (no County Stories publish, no invented inventory).
struct HomeView: View {
  @Environment(AuthSessionStore.self) private var auth
  @Environment(AppNavigation.self) private var nav
  @Environment(ListingCatalog.self) private var catalog
  var openDrawer: () -> Void

  @State private var query = ""
  @State private var buyMode = true
  @State private var rentNote = false
  @State private var sellerNote = false
  @State private var county: CountyStoryCover?

  var body: some View {
    NavigationStack {
      ZStack(alignment: .top) {
        StoryAtmosphereBackground()
        ScrollView {
          VStack(alignment: .leading, spacing: 0) {
            OverlayHeader(openDrawer: openDrawer, clear: true)

            hero
            countyStories
            cityShortcuts
            featuredHomes
            toolCards
          }
          .padding(.bottom, 120)
        }
      }
      .task { await catalog.loadIfNeeded(client: auth.supabaseClient) }
      .sheet(isPresented: $rentNote) {
        rentSheet
          .presentationDetents([.fraction(0.32)])
          .presentationBackground(StoryHomeColors.env1)
      }
      .sheet(isPresented: $sellerNote) {
        sellerSheet
          .presentationDetents([.fraction(0.36)])
          .presentationBackground(StoryHomeColors.env1)
      }
      .sheet(item: $county) { item in
        CountyProfileSheet(county: item)
          .presentationDetents([.medium])
          .presentationBackground(StoryHomeColors.env1)
      }
    }
  }

  private var hero: some View {
    VStack(spacing: 18) {
      Text("Find your next place in East Texas.")
        .font(.system(size: 28, weight: .semibold))
        .foregroundStyle(StoryHomeColors.paper)
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity)
        .padding(.horizontal, 20)
        .padding(.top, 12)

      searchHub
        .padding(.horizontal, 16)
        .padding(.bottom, 8)
    }
  }

  private var searchHub: some View {
    VStack(spacing: 10) {
      HStack(spacing: 0) {
        modePill("Buy", active: buyMode) {
          buyMode = true
        }
        modePill("Rent", active: !buyMode) {
          buyMode = false
        }
      }
      .padding(3)
      .background(StoryHomeColors.env2)
      .clipShape(Capsule(style: .continuous))

      HStack(spacing: 10) {
        TextField(
          "",
          text: $query,
          prompt: Text("Search homes or describe what you want…")
            .foregroundStyle(StoryHomeColors.muted)
        )
        .font(StoryHomeType.ui)
        .foregroundStyle(StoryHomeColors.paper)
        .textInputAutocapitalization(.words)
        .submitLabel(.search)
        .onSubmit { submitSearch() }

        Button(action: submitSearch) {
          Image(systemName: "magnifyingglass")
            .font(.system(size: 16, weight: .semibold))
            .foregroundStyle(StoryHomeColors.navy)
            .frame(width: 40, height: 40)
            .background(StoryHomeColors.gold)
            .clipShape(Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Search")
      }
      .padding(.leading, 16)
      .padding(.trailing, 6)
      .frame(height: 52)
      .background(StoryHomeColors.env2)
      .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.lg, style: .continuous))
    }
  }

  private func modePill(_ title: String, active: Bool, action: @escaping () -> Void) -> some View {
    Button(action: action) {
      Text(title)
        .font(StoryHomeType.uiSemibold)
        .frame(maxWidth: .infinity)
        .padding(.vertical, 10)
        .foregroundStyle(active ? StoryHomeColors.navy : StoryHomeColors.paper.opacity(0.75))
        .background(active ? StoryHomeColors.gold : Color.clear)
        .clipShape(Capsule(style: .continuous))
    }
    .buttonStyle(.plain)
  }

  private func submitSearch() {
    if !buyMode {
      rentNote = true
      return
    }
    nav.openMarketplace(query: query.trimmingCharacters(in: .whitespacesAndNewlines))
  }

  private var countyStories: some View {
    VStack(alignment: .leading, spacing: 10) {
      Text("County Stories")
        .font(StoryHomeType.section)
        .foregroundStyle(StoryHomeColors.paper)
        .padding(.horizontal, 16)

      ScrollView(.horizontal, showsIndicators: false) {
        HStack(spacing: 12) {
          ForEach(CountyStoryCover.launch) { item in
            Button {
              county = item
            } label: {
              CountyStoryTile(county: item)
            }
            .buttonStyle(.plain)
          }
        }
        .padding(.horizontal, 16)
      }
    }
    .padding(.top, 20)
  }

  private var cityShortcuts: some View {
    ScrollView(.horizontal, showsIndicators: false) {
      HStack(spacing: 16) {
        ForEach(CountyStoryCover.cities, id: \.self) { city in
          Button(city) {
            nav.openMarketplace(query: "\(city), TX")
          }
          .font(StoryHomeType.control)
          .foregroundStyle(StoryHomeColors.paper.opacity(0.75))
        }
      }
      .padding(.horizontal, 16)
      .padding(.top, 14)
    }
  }

  private var featuredHomes: some View {
    VStack(alignment: .leading, spacing: 12) {
      HStack(alignment: .bottom) {
        VStack(alignment: .leading, spacing: 4) {
          Text("Homes in East Texas right now")
            .font(StoryHomeType.section)
            .foregroundStyle(StoryHomeColors.paper)
          Text("Live listings from local agents, when they exist.")
            .font(StoryHomeType.meta)
            .foregroundStyle(StoryHomeColors.muted)
        }
        Spacer()
        Button("See marketplace") {
          nav.openMarketplace()
        }
        .font(StoryHomeType.control)
        .fontWeight(.semibold)
        .foregroundStyle(StoryHomeColors.gold)
      }
      .padding(.horizontal, 16)

      if catalog.loading && catalog.listings.isEmpty {
        ProgressView().tint(StoryHomeColors.gold).padding(.leading, 16)
      } else if catalog.featured().isEmpty {
        VStack(spacing: 8) {
          Text("No homes listed yet")
            .font(StoryHomeType.cardTitle)
            .foregroundStyle(StoryHomeColors.paper)
          Text("East Texas listings will appear here as agents publish them.")
            .font(StoryHomeType.meta)
            .foregroundStyle(StoryHomeColors.muted)
            .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 28)
        .padding(.horizontal, 16)
        .background(StoryHomeColors.env1)
        .padding(.horizontal, 16)
      } else {
        VStack(spacing: 16) {
          ForEach(catalog.featured()) { listing in
            NavigationLink {
              ListingDetailView(listing: listing)
            } label: {
              ListingCardView(listing: listing)
            }
            .buttonStyle(.plain)
          }
        }
        .padding(.horizontal, 16)
      }
    }
    .padding(.top, 28)
  }

  private var toolCards: some View {
    VStack(spacing: 12) {
      toolCard(
        title: "Buy a home",
        body: "Search East Texas listings with filters, saves, and agent profiles on every card.",
        cta: "Start searching"
      ) {
        nav.openMarketplace(query: "Lufkin, TX")
      }
      toolCard(
        title: "Sell your home",
        body: "Track views, clicks, and saves from the seller portal on the website. Native does not add billing.",
        cta: "Seller portal"
      ) {
        sellerNote = true
      }
      toolCard(
        title: "For professionals",
        body: "Network, referral board, and tools built by a realtor for East Texas agents.",
        cta: "Enter pro network"
      ) {
        if auth.mayUseStoryProChrome {
          nav.openPro()
        } else {
          nav.openProfile()
        }
      }
    }
    .padding(.horizontal, 16)
    .padding(.top, 28)
  }

  private func toolCard(
    title: String,
    body: String,
    cta: String,
    action: @escaping () -> Void
  ) -> some View {
    Button(action: action) {
      VStack(alignment: .leading, spacing: 8) {
        Text(title)
          .font(StoryHomeType.cardTitle)
          .foregroundStyle(StoryHomeColors.paper)
        Text(body)
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.muted)
          .fixedSize(horizontal: false, vertical: true)
        Text("\(cta) →")
          .font(StoryHomeType.control)
          .fontWeight(.semibold)
          .foregroundStyle(StoryHomeColors.gold)
          .padding(.top, 4)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(18)
      .background(StoryHomeColors.env1)
      .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.lg, style: .continuous))
    }
    .buttonStyle(.plain)
  }

  private var rentSheet: some View {
    VStack(alignment: .leading, spacing: 12) {
      Text("Rent")
        .font(StoryHomeType.section)
        .foregroundStyle(StoryHomeColors.paper)
      Text("Rentals are not listed yet. Same as the website.")
        .font(StoryHomeType.prose)
        .foregroundStyle(StoryHomeColors.muted)
      Spacer()
    }
    .padding(24)
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  private var sellerSheet: some View {
    VStack(alignment: .leading, spacing: 12) {
      Text("Seller portal")
        .font(StoryHomeType.section)
        .foregroundStyle(StoryHomeColors.paper)
      Text("Sellers use a listing passcode on the website. This app does not add billing.")
        .font(StoryHomeType.prose)
        .foregroundStyle(StoryHomeColors.muted)
      Spacer()
    }
    .padding(24)
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

struct CountyStoryCover: Identifiable {
  let id: String
  let name: String
  let shortName: String
  let hubCity: String
  let slug: String
  let coverFile: String

  var coverURL: URL? {
    URL(string: "https://www.storyhome.app/county-stories/pictures/\(coverFile)")
  }

  static let launch: [CountyStoryCover] = [
    .init(id: "48373", name: "Polk County", shortName: "Polk", hubCity: "Livingston", slug: "polk", coverFile: "polk-cover-560.webp"),
    .init(id: "48455", name: "Trinity County", shortName: "Trinity", hubCity: "Groveton", slug: "trinity", coverFile: "trinity-cover-560.webp"),
    .init(id: "48005", name: "Angelina County", shortName: "Angelina", hubCity: "Lufkin", slug: "angelina", coverFile: "angelina-cover-560.webp"),
    .init(id: "48457", name: "Tyler County", shortName: "Tyler", hubCity: "Woodville", slug: "tyler", coverFile: "tyler-cover-560.webp"),
    .init(id: "48407", name: "San Jacinto County", shortName: "San Jacinto", hubCity: "Coldspring", slug: "san-jacinto", coverFile: "san-jacinto-cover-560.webp"),
    .init(id: "48291", name: "Liberty County", shortName: "Liberty", hubCity: "Liberty", slug: "liberty", coverFile: "liberty-cover-560.webp"),
    .init(id: "48471", name: "Walker County", shortName: "Walker", hubCity: "Huntsville", slug: "walker", coverFile: "walker-cover-560.webp"),
  ]

  static let cities = [
    "Lufkin", "Livingston", "Huntsville", "Liberty", "Cleveland", "Woodville",
  ]
}

private struct CountyStoryTile: View {
  let county: CountyStoryCover

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      ZStack {
        StoryHomeColors.env2
        if let url = county.coverURL {
          AsyncImage(url: url) { phase in
            if case .success(let image) = phase {
              image.resizable().scaledToFill()
            }
          }
        }
        LinearGradient(
          colors: [.clear, StoryHomeColors.env0.opacity(0.72)],
          startPoint: .center,
          endPoint: .bottom
        )
        VStack {
          Spacer()
          Text(county.shortName)
            .font(StoryHomeType.uiSemibold)
            .foregroundStyle(StoryHomeColors.paper)
            .padding(.bottom, 10)
        }
      }
      .frame(width: 132, height: 168)
      .clipped()
      .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.lg, style: .continuous))
    }
  }
}

private struct CountyProfileSheet: View {
  let county: CountyStoryCover

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      Text(county.name)
        .font(StoryHomeType.section)
        .foregroundStyle(StoryHomeColors.paper)
      Text("Hub · \(county.hubCity)")
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.gold)
      Text("County covers and county links only. Public County Stories publish stays off — same as the website.")
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.muted)
      Spacer()
    }
    .padding(24)
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}
