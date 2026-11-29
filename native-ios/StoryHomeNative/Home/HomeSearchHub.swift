import SwiftUI

/// One bounded Home search card — Search / Filters / Draw share this shell (web `HomeSearchHub`).
/// Filters expand **inside** the card. Do not present a separate filter sheet from Home.
struct HomeSearchHub: View {
  @Binding var buyMode: Bool
  @Binding var query: String
  @Binding var filters: HomeSearchFilters
  @Binding var area: HomeSearchArea?
  /// Persisted on `AppNavigation` so Filters/Draw mode survives tab switches.
  @Binding var hubView: HomeSearchHubView
  var onSearch: () -> Void
  var onRentUnavailable: () -> Void

  @State private var draft = HomeSearchFilters.default
  @State private var draftArea: HomeSearchArea?
  @State private var activeRange: HomeMeasureZone?
  @State private var exactMode = false
  @State private var drawTool: HomeDrawMapView.HomeDrawTool = .draw
  @State private var mapMounted = false
  @State private var fieldFocused = false
  @FocusState private var queryFocused: Bool

  private let cardMinMapHeight: CGFloat = 320

  var body: some View {
    VStack(spacing: 0) {
      switch hubView {
      case .search:
        searchMode
          .transition(.opacity)
      case .advanced:
        advancedMode
          .transition(.opacity)
      case .map:
        mapMode
          .transition(.opacity)
      }
    }
    .padding(8)
    .frame(maxWidth: .infinity)
    .background(StoryHomeColors.env2)
    .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.lg, style: .continuous))
    .animation(.easeInOut(duration: 0.24), value: hubView)
    .onAppear {
      // Re-hydrate drafts when returning to an open Filters / Draw mode.
      if hubView == .advanced {
        draft = filters.sanitized()
      } else if hubView == .map {
        draftArea = area
        drawTool = area == nil ? .draw : .move
        mapMounted = true
      }
    }
  }

  // MARK: - Summary

  private var searchMode: some View {
    VStack(spacing: 6) {
      HStack(spacing: 0) {
        modePill("Buy", active: buyMode) { buyMode = true }
        modePill("Rent", active: !buyMode) { buyMode = false }
      }
      .padding(2)
      .background(StoryHomeColors.env0.opacity(0.35))
      .clipShape(Capsule(style: .continuous))
      .frame(maxWidth: .infinity, alignment: .leading)

      HStack(spacing: 8) {
        Image(systemName: "magnifyingglass")
          .font(.system(size: 14, weight: .semibold))
          .foregroundStyle(StoryHomeColors.gold)
        TextField(
          "",
          text: $query,
          prompt: Text(
            fieldFocused || !query.isEmpty
              ? ""
              : "Search homes or describe what you want…"
          )
          .foregroundStyle(StoryHomeColors.muted)
        )
        .font(.system(size: 16))
        .foregroundStyle(StoryHomeColors.paper)
        .textInputAutocapitalization(.words)
        .submitLabel(.search)
        .focused($queryFocused)
        .onSubmit(submitPrimary)
      }
      .padding(.horizontal, 12)
      .frame(height: 48)
      .background(StoryHomeColors.env0)
      .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
      .onChange(of: queryFocused) { _, focused in
        fieldFocused = focused
      }

      HStack(spacing: 8) {
        roundTrigger(
          titleTop: "Filters",
          titleBottom: nil,
          badgeText: filters.activeCount > 0 ? "\(filters.activeCount)" : nil,
          badgeCheck: false
        ) {
          openAdvanced()
        }
        .accessibilityLabel(
          filters.activeCount > 0
            ? "Filters, \(filters.activeCount) selected"
            : "Filters"
        )

        roundTrigger(
          titleTop: "Draw",
          titleBottom: "map",
          badgeText: nil,
          badgeCheck: area != nil
        ) {
          openMap()
        }
        .accessibilityLabel(area != nil ? "Draw map, area drawn" : "Draw map")

        primaryButton(title: "Search", count: nil, action: submitPrimary)
      }
    }
  }

  // MARK: - Advanced (Filters in-card)

  private var advancedMode: some View {
    VStack(alignment: .leading, spacing: 8) {
      // Web `.story-home-mobile-actions`: equal 3-col Back | Clear | Apply
      HStack(spacing: 8) {
        chromeTextButton("Back", emphasis: 0.7, action: cancelAdvanced)
          .frame(maxWidth: .infinity, minHeight: 40, alignment: .leading)
        chromeTextButton("Clear", emphasis: 0.6, action: clearDraft)
          .frame(maxWidth: .infinity, minHeight: 40)
        applyChromeButton(title: "Apply", count: draft.activeCount, action: applyAdvanced)
          .frame(maxWidth: .infinity, minHeight: 40)
      }

      if !buyMode {
        Text("Rentals are not listed yet. Same as the website.")
          .font(.system(size: 11))
          .foregroundStyle(StoryHomeColors.paper.opacity(0.65))
      }

      HStack(spacing: 4) {
        ForEach(HomeMeasureZone.allCases) { zone in
          measureZoneButton(zone)
        }
      }

      measureEditor
        .frame(minHeight: 96)
        .padding(8)
        .frame(maxWidth: .infinity)
        .background(StoryHomeColors.env1)
        .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))

      // Body scrolls inside the card so Back/Clear/Apply stay visible above dock.
      ScrollView {
        VStack(alignment: .leading, spacing: 10) {
          chipSection(title: "Beds", options: HomeSearchRollers.bedOptions, value: draft.beds) {
            draft.beds = $0
          }
          chipSection(title: "Baths", options: HomeSearchRollers.bathOptions, value: draft.baths) {
            draft.baths = $0
          }

          Text("Type")
            .font(StoryHomeType.monoSection)
            .foregroundStyle(StoryHomeColors.gold)
          LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 6), count: 5), spacing: 6) {
            ForEach(HomeSearchRollers.typeTiles, id: \.type) { tile in
              iconTile(
                label: tile.label,
                systemImage: tile.systemImage,
                active: draft.propertyTypes.contains(tile.type),
                enabled: true
              ) {
                if draft.propertyTypes.contains(tile.type) {
                  draft.propertyTypes.remove(tile.type)
                } else {
                  draft.propertyTypes.insert(tile.type)
                }
              }
            }
          }

          Text("Features")
            .font(StoryHomeType.monoSection)
            .foregroundStyle(StoryHomeColors.gold)
          LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 6), count: 3), spacing: 6) {
            ForEach(HomeSearchRollers.featureTiles, id: \.key) { tile in
              iconTile(
                label: tile.label,
                systemImage: tile.systemImage,
                active: featureActive(tile.key),
                enabled: tile.ready
              ) {
                toggleFeature(tile.key)
              }
            }
          }

          Text("HOA")
            .font(StoryHomeType.monoSection)
            .foregroundStyle(StoryHomeColors.gold)
          HStack(spacing: 6) {
            ForEach(HomeSearchFilters.HoaChoice.allCases) { choice in
              chip(choice.label, active: draft.hoa == choice) {
                draft.hoa = choice
              }
            }
          }
        }
        .padding(.bottom, 8)
      }
      .frame(maxHeight: 280)
    }
  }

  @ViewBuilder
  private var measureEditor: some View {
    if let activeRange {
      VStack(alignment: .leading, spacing: 8) {
        HStack {
          Text(activeRange.label.uppercased())
            .font(StoryHomeType.monoSection)
            .foregroundStyle(StoryHomeColors.gold)
          Spacer()
          Button(exactMode ? "Rollers" : "Exact") {
            exactMode.toggle()
          }
          .font(.system(size: 11, weight: .semibold))
          .foregroundStyle(StoryHomeColors.gold)
          .frame(minHeight: 40)
        }

        if exactMode {
          HStack(spacing: 8) {
            exactField(placeholder: "Min", text: boundBinding(activeRange, max: false))
            exactField(placeholder: "Max", text: boundBinding(activeRange, max: true))
          }
        } else {
          HStack(spacing: 8) {
            rollerColumn(
              title: "MIN",
              steps: minSteps(for: activeRange),
              selection: boundBinding(activeRange, max: false)
            )
            rollerColumn(
              title: "MAX",
              steps: maxSteps(for: activeRange),
              selection: boundBinding(activeRange, max: true)
            )
          }
          .frame(height: 88)
        }
      }
    } else {
      Text("Select Price, Acres, Sq Ft, or Year")
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.muted)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .center)
    }
  }

  // MARK: - Map (Draw in-card)

  private var mapMode: some View {
    VStack(alignment: .leading, spacing: 8) {
      HStack(spacing: 8) {
        chromeTextButton("Back", emphasis: 0.7, action: cancelMap)
          .frame(maxWidth: .infinity, minHeight: 40, alignment: .leading)
        chromeTextButton("Clear", emphasis: 0.6) {
          draftArea = nil
          drawTool = .draw
        }
        .frame(maxWidth: .infinity, minHeight: 40)
        applyChromeButton(title: "Apply", count: nil, action: applyMap)
          .frame(maxWidth: .infinity, minHeight: 40)
      }

      HStack(spacing: 6) {
        toolChip("Draw", active: drawTool == .draw) { drawTool = .draw }
        toolChip("Move", active: drawTool == .move) { drawTool = .move }
        Spacer()
        Text(drawTool == .draw ? "Draw around the area you want." : "Move the map, then tap Draw.")
          .font(.system(size: 11))
          .foregroundStyle(StoryHomeColors.muted)
          .lineLimit(1)
      }

      ZStack {
        if mapMounted {
          HomeDrawMapView(area: $draftArea, tool: drawTool, isActive: hubView == .map)
        } else {
          StoryHomeColors.env1
            .overlay {
              ProgressView().tint(StoryHomeColors.gold)
            }
        }
      }
      .frame(maxWidth: .infinity)
      .frame(height: cardMinMapHeight)
      .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
      .overlay {
        RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous)
          .stroke(StoryHomeColors.gold.opacity(0.35), lineWidth: 1)
      }
    }
  }

  // MARK: - Actions

  private func openAdvanced() {
    draft = filters.sanitized()
    activeRange = nil
    exactMode = false
    hubView = .advanced
  }

  private func cancelAdvanced() {
    draft = filters.sanitized()
    activeRange = nil
    hubView = .search
  }

  private func clearDraft() {
    draft = .default
  }

  private func applyAdvanced() {
    filters = draft.sanitized()
    activeRange = nil
    hubView = .search
  }

  private func openMap() {
    draftArea = area
    drawTool = area == nil ? .draw : .move
    mapMounted = true
    hubView = .map
  }

  private func cancelMap() {
    draftArea = area
    hubView = .search
  }

  private func applyMap() {
    area = draftArea
    hubView = .search
  }

  private func submitPrimary() {
    if hubView == .advanced {
      applyAdvanced()
      return
    }
    if hubView == .map {
      applyMap()
      return
    }
    if !buyMode {
      onRentUnavailable()
      return
    }
    onSearch()
  }

  // MARK: - Bindings / helpers

  private func baseSteps(for zone: HomeMeasureZone) -> [RollerStep] {
    switch zone {
    case .price: return buyMode ? HomeSearchRollers.buyPrice : HomeSearchRollers.rentPrice
    case .acres: return HomeSearchRollers.acres
    case .sqft: return HomeSearchRollers.sqft
    case .year: return HomeSearchRollers.years
    }
  }

  /// After min is chosen, max picker’s lowest numeric option is that min (Any stays).
  private func maxSteps(for zone: HomeMeasureZone) -> [RollerStep] {
    HomeBoundSanitize.constrainMaxSteps(baseSteps(for: zone), min: draft.boundValue(zone, max: false))
  }

  private func minSteps(for zone: HomeMeasureZone) -> [RollerStep] {
    HomeBoundSanitize.constrainMinSteps(baseSteps(for: zone), max: draft.boundValue(zone, max: true))
  }

  private func boundBinding(_ zone: HomeMeasureZone, max: Bool) -> Binding<String> {
    Binding(
      get: { draft.boundValue(zone, max: max) },
      set: { next in
        if max {
          draft.applyMax(zone, nextMax: next)
        } else {
          draft.applyMin(zone, nextMin: next)
        }
      }
    )
  }

  private func boundSummary(_ zone: HomeMeasureZone) -> (String, String) {
    switch zone {
    case .price:
      return (HomeBoundFormat.compactPrice(draft.priceMin), HomeBoundFormat.compactPrice(draft.priceMax))
    case .acres:
      return (HomeBoundFormat.compactAcres(draft.acresMin), HomeBoundFormat.compactAcres(draft.acresMax))
    case .sqft:
      return (HomeBoundFormat.compactSqft(draft.sqftMin), HomeBoundFormat.compactSqft(draft.sqftMax))
    case .year:
      return (HomeBoundFormat.year(draft.yearMin), HomeBoundFormat.year(draft.yearMax))
    }
  }

  private func featureActive(_ key: String) -> Bool {
    switch key {
    case "garage": return draft.garage
    case "office": return draft.office
    case "pool": return draft.pool
    default: return false
    }
  }

  private func toggleFeature(_ key: String) {
    switch key {
    case "garage": draft.garage.toggle()
    case "office": draft.office.toggle()
    case "pool": draft.pool.toggle()
    default: break
    }
  }

  // MARK: - Chrome pieces

  private func modePill(_ title: String, active: Bool, action: @escaping () -> Void) -> some View {
    Button(action: action) {
      Text(title)
        .font(.system(size: 12, weight: .semibold))
        .frame(minWidth: 44)
        .padding(.horizontal, 10)
        .padding(.vertical, 8)
        .foregroundStyle(active ? StoryHomeColors.navy : StoryHomeColors.paper.opacity(0.7))
        .background(active ? StoryHomeColors.gold : Color.clear)
        .clipShape(Capsule(style: .continuous))
    }
    .buttonStyle(.plain)
  }

  private func roundTrigger(
    titleTop: String,
    titleBottom: String?,
    badgeText: String?,
    badgeCheck: Bool,
    action: @escaping () -> Void
  ) -> some View {
    Button(action: action) {
      ZStack(alignment: .topTrailing) {
        VStack(spacing: 1) {
          Text(titleTop)
            .font(.system(size: 10, weight: .bold))
          if let titleBottom {
            Text(titleBottom)
              .font(.system(size: 10, weight: .bold))
          }
        }
        .foregroundStyle(StoryHomeColors.paper)
        .frame(width: 48, height: 48)

        if let badgeText {
          Text(badgeText)
            .font(.system(size: 9, weight: .bold))
            .foregroundStyle(StoryHomeColors.navy)
            .frame(minWidth: 16, minHeight: 16)
            .padding(.horizontal, 3)
            .background(StoryHomeColors.gold)
            .clipShape(Capsule(style: .continuous))
            .offset(x: 4, y: -4)
        } else if badgeCheck {
          Image(systemName: "checkmark")
            .font(.system(size: 8, weight: .bold))
            .foregroundStyle(StoryHomeColors.navy)
            .frame(width: 16, height: 16)
            .background(StoryHomeColors.gold)
            .clipShape(Circle())
            .offset(x: 4, y: -4)
        }
      }
      .background(StoryHomeColors.env0.opacity(0.55))
      .clipShape(Circle())
    }
    .buttonStyle(.plain)
  }

  private func primaryButton(title: String, count: Int?, action: @escaping () -> Void) -> some View {
    Button(action: action) {
      HStack(spacing: 4) {
        Text(title)
          .font(.system(size: 14, weight: .bold))
        if let count {
          Text("\(count)")
            .font(.system(size: 10, weight: .bold))
            .foregroundStyle(StoryHomeColors.navy.opacity(0.85))
            .frame(minWidth: 18, minHeight: 16)
            .background(StoryHomeColors.navy.opacity(0.15))
            .clipShape(Capsule(style: .continuous))
            .opacity(count > 0 ? 1 : 0)
        }
      }
      .foregroundStyle(StoryHomeColors.navy)
      .frame(maxWidth: .infinity)
      .frame(minHeight: 40)
      .padding(.horizontal, 12)
      .background(StoryHomeColors.gold)
      .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
    }
    .buttonStyle(.plain)
  }

  /// Compact Apply for Filters/Draw chrome — equal column with Back/Clear (not full-bleed).
  private func applyChromeButton(title: String, count: Int?, action: @escaping () -> Void) -> some View {
    Button(action: action) {
      HStack(spacing: 4) {
        Text(title)
          .font(.system(size: 13, weight: .bold))
        if let count, count > 0 {
          Text("\(count)")
            .font(.system(size: 10, weight: .bold))
            .foregroundStyle(StoryHomeColors.navy.opacity(0.85))
            .frame(minWidth: 16, minHeight: 16)
            .background(StoryHomeColors.navy.opacity(0.15))
            .clipShape(Capsule(style: .continuous))
        }
      }
      .foregroundStyle(StoryHomeColors.navy)
      .frame(maxWidth: .infinity)
      .frame(minHeight: 40)
      .background(StoryHomeColors.gold)
      .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
    }
    .buttonStyle(.plain)
  }

  private func chromeTextButton(_ title: String, emphasis: Double, action: @escaping () -> Void) -> some View {
    Button(title, action: action)
      .font(.system(size: 12, weight: .semibold))
      .foregroundStyle(StoryHomeColors.paper.opacity(emphasis))
      .buttonStyle(.plain)
  }

  private func measureZoneButton(_ zone: HomeMeasureZone) -> some View {
    let open = activeRange == zone
    let bounds = boundSummary(zone)
    return Button {
      activeRange = open ? nil : zone
      exactMode = false
    } label: {
      VStack(spacing: 2) {
        Text(zone.label.uppercased())
          .font(.system(size: 9, weight: .bold))
          .foregroundStyle(open ? StoryHomeColors.gold : StoryHomeColors.paper.opacity(0.7))
        Text(bounds.0)
          .font(.system(size: 9, weight: .medium))
          .foregroundStyle(StoryHomeColors.muted)
          .lineLimit(1)
        Text(bounds.1)
          .font(.system(size: 9, weight: .medium))
          .foregroundStyle(StoryHomeColors.muted)
          .lineLimit(1)
      }
      .frame(maxWidth: .infinity)
      .frame(minHeight: 44)
      .padding(.vertical, 4)
      .background(open ? StoryHomeColors.navy.opacity(0.55) : StoryHomeColors.env0.opacity(0.45))
      .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
    }
    .buttonStyle(.plain)
  }

  private func chipSection(
    title: String,
    options: [(id: String, label: String)],
    value: String,
    onChange: @escaping (String) -> Void
  ) -> some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(title)
        .font(StoryHomeType.monoSection)
        .foregroundStyle(StoryHomeColors.gold)
      ScrollView(.horizontal, showsIndicators: false) {
        HStack(spacing: 4) {
          ForEach(options, id: \.id) { option in
            chip(option.label, active: value == option.id) {
              onChange(option.id)
            }
          }
        }
      }
    }
  }

  private func chip(_ label: String, active: Bool, action: @escaping () -> Void) -> some View {
    Button(action: action) {
      Text(label)
        .font(.system(size: 10, weight: .semibold))
        .padding(.horizontal, 8)
        .frame(minHeight: 28)
        .foregroundStyle(active ? StoryHomeColors.navy : StoryHomeColors.paper.opacity(0.65))
        .background(active ? StoryHomeColors.gold : Color.clear)
        .clipShape(Capsule(style: .continuous))
    }
    .buttonStyle(.plain)
  }

  private func iconTile(
    label: String,
    systemImage: String,
    active: Bool,
    enabled: Bool,
    action: @escaping () -> Void
  ) -> some View {
    Button(action: action) {
      VStack(spacing: 4) {
        Image(systemName: systemImage)
          .font(.system(size: 14, weight: .semibold))
        Text(label)
          .font(.system(size: 9, weight: .semibold))
          .lineLimit(1)
          .minimumScaleFactor(0.8)
      }
      .foregroundStyle(
        !enabled
          ? StoryHomeColors.muted.opacity(0.45)
          : (active ? StoryHomeColors.gold : StoryHomeColors.paper.opacity(0.75))
      )
      .frame(maxWidth: .infinity)
      .frame(minHeight: 48)
      .background(active && enabled ? StoryHomeColors.navy : StoryHomeColors.env0.opacity(0.45))
      .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
      .opacity(enabled ? 1 : 0.55)
    }
    .buttonStyle(.plain)
    .disabled(!enabled)
    .accessibilityLabel(enabled ? label : "\(label), not available yet")
  }

  private func toolChip(_ title: String, active: Bool, action: @escaping () -> Void) -> some View {
    Button(action: action) {
      Text(title)
        .font(StoryHomeType.monoSection)
        .foregroundStyle(active ? StoryHomeColors.gold : StoryHomeColors.paper.opacity(0.7))
        .padding(.horizontal, 12)
        .frame(minHeight: 36)
        .background(active ? StoryHomeColors.navy : StoryHomeColors.env1)
        .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
    }
    .buttonStyle(.plain)
  }

  private func rollerColumn(title: String, steps: [RollerStep], selection: Binding<String>) -> some View {
    let safeSelection = Binding<String>(
      get: {
        let current = selection.wrappedValue
        if steps.contains(where: { $0.value == current }) { return current }
        return ""
      },
      set: { selection.wrappedValue = $0 }
    )
    return VStack(spacing: 2) {
      Text(title)
        .font(.system(size: 9, weight: .bold))
        .foregroundStyle(StoryHomeColors.muted)
      Picker(title, selection: safeSelection) {
        ForEach(steps) { step in
          Text(step.label).tag(step.value)
        }
      }
      .pickerStyle(.wheel)
      .frame(maxWidth: .infinity)
      .clipped()
      .compositingGroup()
    }
  }

  private func exactField(placeholder: String, text: Binding<String>) -> some View {
    TextField(placeholder, text: text)
      .keyboardType(.decimalPad)
      .font(StoryHomeType.ui)
      .foregroundStyle(StoryHomeColors.paper)
      .padding(.horizontal, 10)
      .frame(height: 40)
      .background(StoryHomeColors.env0)
      .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
  }
}
