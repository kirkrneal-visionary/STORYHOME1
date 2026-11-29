import SwiftUI

/// Market Study destination — folders, county filter, relative timestamps, Observation Feed.
/// Same `/api/shi/studies/*` + `/api/shi/changes` as web. Does not re-split Farms / Study Vault.
struct MarketStudyListView: View {
  @Environment(AuthSessionStore.self) private var auth
  let openDrawer: () -> Void
  var onOpenOnMap: (ResearchMapView.CameraFocus) -> Void

  @State private var folderGroups: [FolderGroup] = []
  @State private var legacyFarms: [FarmDTO] = []
  @State private var countyFilter = ""
  @State private var status: String?
  @State private var busy = false

  @State private var feedSource = ""
  @State private var feedChanges: [CountyChangeDTO] = []
  @State private var feedReadiness: ObservationReadinessDTO?
  @State private var feedNote: String?
  @State private var feedError: String?
  @State private var feedBusy = false

  private let api = StoryHomeAPIClient()

  struct FolderGroup: Identifiable {
    let id: String
    let folderName: String
    let countyName: String?
    let countySource: String?
    let frames: [ListedStudy]
  }

  struct ListedStudy: Identifiable {
    let id: String
    let name: String
    let subtitle: String
    let lat: Double?
    let lng: Double?
    let zoom: Double?
  }

  var body: some View {
    ZStack {
      StoryAtmosphereBackground()
      VStack(spacing: 0) {
        header
        if busy && folderGroups.isEmpty && legacyFarms.isEmpty {
          ProgressView()
            .tint(StoryHomeColors.gold)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        } else {
          ScrollView {
            LazyVStack(alignment: .leading, spacing: 12) {
              if let status {
                Text(status)
                  .font(StoryHomeType.meta)
                  .foregroundStyle(StoryHomeColors.gold)
              }

              Text("Saved studies use the same Market Study tables as the website. Observation Feed shows CAD diffs between pulls — not deeds.")
                .font(StoryHomeType.meta)
                .foregroundStyle(StoryHomeColors.muted)

              countyChips

              if folderGroups.isEmpty && legacyFarms.isEmpty && !busy {
                Text(
                  countyFilter.isEmpty
                    ? "No Market Studies yet. Save one from Research."
                    : "No studies in this county."
                )
                .font(StoryHomeType.ui)
                .foregroundStyle(StoryHomeColors.muted)
                .padding(.top, 8)
              }

              ForEach(folderGroups) { group in
                folderSection(group)
              }

              if !legacyFarms.isEmpty {
                Text("LEGACY WATCHED TERRITORIES")
                  .font(StoryHomeType.monoSection)
                  .tracking(1.2)
                  .foregroundStyle(StoryHomeColors.gold)
                  .padding(.top, 8)
                ForEach(legacyFarms) { farm in
                  farmRow(farm)
                }
              }

              observationFeed
            }
            .padding(.horizontal, 16)
            .padding(.top, 12)
            .padding(.bottom, 120)
          }
        }
      }
    }
    .task { await reload() }
    .onChange(of: countyFilter) { _, next in
      Task { await reload() }
      if feedSource.isEmpty, !next.isEmpty {
        feedSource = next
        Task { await loadFeed() }
      }
    }
    .onChange(of: feedSource) { _, _ in
      Task { await loadFeed() }
    }
  }

  private var header: some View {
    HStack {
      Button(action: openDrawer) {
        StoryInitialsAvatar(initials: auth.initials, size: 32)
      }
      .buttonStyle(.plain)
      VStack(alignment: .leading, spacing: 2) {
        Text("Market Study")
          .font(StoryHomeType.section)
          .foregroundStyle(StoryHomeColors.paper)
        Text(headerSubtitle)
          .font(StoryHomeType.caption)
          .foregroundStyle(StoryHomeColors.muted)
      }
      Spacer()
      Button {
        Task {
          await reload()
          if !feedSource.isEmpty { await loadFeed() }
        }
      } label: {
        Image(systemName: "arrow.clockwise")
          .foregroundStyle(StoryHomeColors.gold)
          .frame(width: 40, height: 40)
      }
      .buttonStyle(.plain)
      .disabled(busy)
    }
    .padding(.horizontal, 16)
    .padding(.top, 12)
    .padding(.bottom, 8)
  }

  private var headerSubtitle: String {
    let count = folderGroups.reduce(0) { $0 + $1.frames.count }
    if count > 0 {
      return "\(count) studies · folders · feed"
    }
    return "Folders · county · observation feed"
  }

  private var countyChips: some View {
    ScrollView(.horizontal, showsIndicators: false) {
      HStack(spacing: 8) {
        countyChip(title: "All", source: "", active: countyFilter.isEmpty)
        ForEach(LaunchCounty.allCases) { county in
          countyChip(
            title: county.name,
            source: county.rawValue,
            active: countyFilter == county.rawValue
          )
        }
      }
    }
  }

  private func countyChip(title: String, source: String, active: Bool) -> some View {
    Button {
      countyFilter = source
    } label: {
      Text(title)
        .font(StoryHomeType.monoMeta)
        .foregroundStyle(active ? StoryHomeColors.gold : StoryHomeColors.paper.opacity(0.75))
        .padding(.horizontal, 10)
        .frame(minHeight: 36)
        .background(active ? StoryHomeColors.navy : StoryHomeColors.env2.opacity(0.85))
        .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
    }
    .buttonStyle(.plain)
  }

  private func folderSection(_ group: FolderGroup) -> some View {
    VStack(alignment: .leading, spacing: 8) {
      HStack(alignment: .firstTextBaseline) {
        Text((group.folderName).uppercased())
          .font(StoryHomeType.monoSection)
          .tracking(1.2)
          .foregroundStyle(StoryHomeColors.gold)
        Spacer()
        if let county = group.countyName {
          Text(county)
            .font(StoryHomeType.caption)
            .foregroundStyle(StoryHomeColors.muted)
        }
      }
      if group.frames.isEmpty {
        Text("Empty folder")
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.muted)
      } else {
        ForEach(group.frames) { study in
          studyRow(study)
        }
      }
    }
    .padding(.top, 4)
  }

  private func studyRow(_ study: ListedStudy) -> some View {
    Button {
      guard let lat = study.lat, let lng = study.lng else {
        status = "This study has no map center yet."
        return
      }
      onOpenOnMap(.init(latitude: lat, longitude: lng, zoom: study.zoom ?? 14))
    } label: {
      VStack(alignment: .leading, spacing: 6) {
        Text(study.name)
          .font(StoryHomeType.cardTitle)
          .foregroundStyle(StoryHomeColors.paper)
          .multilineTextAlignment(.leading)
        Text(study.subtitle)
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.muted)
        Text("Open on map")
          .font(StoryHomeType.monoMeta)
          .foregroundStyle(StoryHomeColors.gold)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(14)
      .background(StoryHomeColors.env2.opacity(0.7))
      .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
    }
    .buttonStyle(.plain)
  }

  private func farmRow(_ farm: FarmDTO) -> some View {
    Button {
      guard let lat = farm.mapCenterLat, let lng = farm.mapCenterLng else {
        status = "This territory has no map center."
        return
      }
      onOpenOnMap(.init(latitude: lat, longitude: lng, zoom: farm.mapZoom ?? 13))
    } label: {
      VStack(alignment: .leading, spacing: 6) {
        Text(farm.name ?? "Territory")
          .font(StoryHomeType.cardTitle)
          .foregroundStyle(StoryHomeColors.paper)
        Text(farm.countyName ?? farm.countySource ?? "County")
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.muted)
        Text("Open on map")
          .font(StoryHomeType.monoMeta)
          .foregroundStyle(StoryHomeColors.gold)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(14)
      .background(StoryHomeColors.env2.opacity(0.55))
      .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
    }
    .buttonStyle(.plain)
  }

  private var observationFeed: some View {
    VStack(alignment: .leading, spacing: 10) {
      Text("COUNTY OBSERVATION FEED")
        .font(StoryHomeType.monoSection)
        .tracking(1.2)
        .foregroundStyle(StoryHomeColors.gold)
        .padding(.top, 12)

      Text("CAD field changes between county pulls — owner, address, value, acreage, or presence. Not deed history.")
        .font(StoryHomeType.meta)
        .foregroundStyle(StoryHomeColors.muted)

      ScrollView(.horizontal, showsIndicators: false) {
        HStack(spacing: 8) {
          ForEach(LaunchCounty.allCases) { county in
            Button {
              feedSource = county.rawValue
            } label: {
              Text(county.name)
                .font(StoryHomeType.monoMeta)
                .foregroundStyle(
                  feedSource == county.rawValue
                    ? StoryHomeColors.gold
                    : StoryHomeColors.paper.opacity(0.75)
                )
                .padding(.horizontal, 10)
                .frame(minHeight: 34)
                .background(
                  feedSource == county.rawValue
                    ? StoryHomeColors.navy
                    : StoryHomeColors.env2.opacity(0.85)
                )
                .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.sm, style: .continuous))
            }
            .buttonStyle(.plain)
          }
        }
      }

      if feedSource.isEmpty {
        Text("Pick a county to load the feed.")
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.muted)
      } else if feedBusy {
        ProgressView()
          .tint(StoryHomeColors.gold)
          .frame(maxWidth: .infinity)
          .padding(.vertical, 8)
      } else {
        if let readiness = feedReadiness {
          Text(
            [
              readiness.statusLabel ?? readiness.status,
              readiness.detail,
            ]
            .compactMap { $0 }
            .joined(separator: " — ")
          )
          .font(StoryHomeType.meta)
          .foregroundStyle(StoryHomeColors.muted)
        }
        if let feedError, !feedError.isEmpty {
          Text(feedError)
            .font(StoryHomeType.meta)
            .foregroundStyle(StoryHomeColors.gold)
        }
        if let feedNote, !feedNote.isEmpty, feedChanges.isEmpty {
          Text(feedNote)
            .font(StoryHomeType.caption)
            .foregroundStyle(StoryHomeColors.muted)
        }
        if feedChanges.isEmpty && feedError == nil {
          Text("No observation events for this county yet.")
            .font(StoryHomeType.ui)
            .foregroundStyle(StoryHomeColors.muted)
        }
        ForEach(feedChanges) { change in
          VStack(alignment: .leading, spacing: 4) {
            Text(change.summary ?? change.fieldLabel ?? change.field ?? "Change")
              .font(StoryHomeType.ui)
              .foregroundStyle(StoryHomeColors.paper)
            HStack {
              if let prop = change.propId {
                Text("Prop \(prop)")
                  .font(StoryHomeType.monoMeta)
                  .foregroundStyle(StoryHomeColors.gold)
              }
              Spacer()
              if let when = Self.formatUpdated(change.observedAt) {
                Text(when)
                  .font(StoryHomeType.caption)
                  .foregroundStyle(StoryHomeColors.muted)
              }
            }
          }
          .frame(maxWidth: .infinity, alignment: .leading)
          .padding(12)
          .background(StoryHomeColors.env2.opacity(0.65))
          .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
        }
      }
    }
  }

  /// Web-friendly relative stamp — avoid raw ISO flat strings.
  private static func formatUpdated(_ raw: String?) -> String? {
    guard let raw, !raw.isEmpty else { return nil }
    let iso = ISO8601DateFormatter()
    iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    var date = iso.date(from: raw)
    if date == nil {
      iso.formatOptions = [.withInternetDateTime]
      date = iso.date(from: raw)
    }
    guard let date else { return raw }
    let formatter = RelativeDateTimeFormatter()
    formatter.unitsStyle = .short
    return formatter.localizedString(for: date, relativeTo: Date())
  }

  private func reload() async {
    guard let token = auth.accessToken else {
      status = "Sign in required."
      return
    }
    busy = true
    status = nil
    defer { busy = false }
    do {
      let folders = try await api.listStudyFolders(
        accessToken: token,
        countySource: countyFilter.isEmpty ? nil : countyFilter
      )
      var groups: [FolderGroup] = []
      for folder in folders.folders {
        let payload = try await api.listMarketFrames(accessToken: token, folderId: folder.id)
        let listed = payload.frames.map { frame in
          ListedStudy(
            id: frame.id,
            name: frame.name ?? "Market Study",
            subtitle: [
              Self.formatUpdated(frame.updatedAt),
            ]
            .compactMap { $0 }
            .joined(separator: " · "),
            lat: frame.mapCenterLat,
            lng: frame.mapCenterLng,
            zoom: frame.mapZoom
          )
        }
        groups.append(
          FolderGroup(
            id: folder.id,
            folderName: folder.name ?? "Folder",
            countyName: folder.countyName,
            countySource: folder.countySource,
            frames: listed
          )
        )
      }
      folderGroups = groups

      let farms = try await api.listFarms(accessToken: token)
      if countyFilter.isEmpty {
        legacyFarms = farms.farms
      } else {
        legacyFarms = farms.farms.filter { $0.countySource == countyFilter }
      }
    } catch {
      status = error.localizedDescription
    }
  }

  private func loadFeed() async {
    guard !feedSource.isEmpty else {
      feedChanges = []
      feedReadiness = nil
      feedNote = nil
      feedError = nil
      return
    }
    guard let token = auth.accessToken else {
      feedError = "Sign in required."
      return
    }
    feedBusy = true
    feedError = nil
    defer { feedBusy = false }
    do {
      let payload = try await api.listCountyChanges(
        accessToken: token,
        source: feedSource,
        limit: 40
      )
      feedChanges = payload.changes ?? []
      feedReadiness = payload.readiness
      feedNote = payload.note
      if let err = payload.error, !err.isEmpty {
        feedError = err
      }
    } catch {
      feedChanges = []
      feedReadiness = nil
      feedError = error.localizedDescription
    }
  }
}
