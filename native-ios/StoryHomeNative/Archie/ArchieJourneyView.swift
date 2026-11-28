import SwiftUI

/// M1 Archie journey against the real backend (no mocks):
/// select parcel → inspect research → save Market Study → reopen study.
struct ArchieJourneyView: View {
  @Environment(AuthSessionStore.self) private var auth
  let openDrawer: () -> Void

  @State private var selected: ResearchMapView.ParcelPick?
  @State private var property: PropertyDTO?
  @State private var status: String?
  @State private var busy = false
  @State private var savedFrameId: String?
  @State private var cameraFocus: ResearchMapView.CameraFocus?
  @State private var sheetDetent: PresentationDetent = .medium

  private let api = StoryHomeAPIClient()

  var body: some View {
    ZStack(alignment: .topLeading) {
      ResearchMapView(
        onParcelPicked: { pick in
          selected = pick
          Task { await loadProperty(pick) }
        },
        cameraFocus: cameraFocus
      )
      .ignoresSafeArea()

      HStack {
        Button(action: openDrawer) {
          Image(systemName: "person.crop.circle")
            .font(.title2)
            .foregroundStyle(StoryHomeColors.paper)
            .padding(10)
            .background(StoryHomeColors.env1.opacity(0.85))
            .clipShape(Circle())
        }
        .padding(.leading, 16)
        .padding(.top, 12)

        Spacer()

        Text("Archie")
          .font(.headline)
          .foregroundStyle(StoryHomeColors.paper)
          .padding(.top, 16)

        Spacer()
        Color.clear.frame(width: 44, height: 44)
          .padding(.trailing, 16)
      }
    }
    .sheet(isPresented: Binding(
      get: { selected != nil },
      set: { if !$0 { selected = nil; property = nil } }
    )) {
      researchSheet
        .presentationDetents([.medium, .large], selection: $sheetDetent)
        .presentationDragIndicator(.visible)
        .presentationBackground(StoryHomeColors.env1)
    }
  }

  private var researchSheet: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 14) {
        Text("Property")
          .font(.title3.weight(.semibold))
          .foregroundStyle(StoryHomeColors.paper)

        if let property {
          row("Parcel", property.propId)
          if let address = property.situsAddress { row("Address", address) }
          if let owner = property.ownerName { row("Owner", owner) }
          if let county = property.countyName { row("County", county) }
          if let acres = property.acres {
            row("Acres", String(format: "%.2f", acres))
          }
          if let value = property.marketValue {
            row("Market value", value.formatted(.currency(code: "USD")))
          }
        } else if busy {
          ProgressView().tint(StoryHomeColors.gold)
        } else {
          Text(status ?? "Tap a parcel on the map.")
            .foregroundStyle(StoryHomeColors.paper.opacity(0.65))
        }

        if let status {
          Text(status)
            .font(.footnote)
            .foregroundStyle(StoryHomeColors.gold)
        }

        if auth.mayUseStoryProChrome {
          Button {
            Task { await saveStudy() }
          } label: {
            Text(busy ? "Working…" : "Save as Market Study")
              .frame(maxWidth: .infinity)
              .padding(.vertical, 12)
              .background(StoryHomeColors.gold)
              .foregroundStyle(StoryHomeColors.navy)
              .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
          }
          .disabled(busy || selected == nil)

          if savedFrameId != nil {
            Button {
              Task { await reopenStudy() }
            } label: {
              Text("Reopen saved study")
                .frame(maxWidth: .infinity)
                .padding(.vertical, 12)
                .background(StoryHomeColors.navy)
                .foregroundStyle(StoryHomeColors.gold)
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            }
            .disabled(busy)
          }
        } else {
          Text("Archie’s Intelligence needs a Story Pro account. The server enforces this — chrome alone does not grant access.")
            .font(.footnote)
            .foregroundStyle(StoryHomeColors.paper.opacity(0.6))
        }
      }
      .padding(20)
      .padding(.bottom, 40)
    }
  }

  private func row(_ label: String, _ value: String) -> some View {
    VStack(alignment: .leading, spacing: 2) {
      Text(label)
        .font(.caption)
        .foregroundStyle(StoryHomeColors.paper.opacity(0.5))
      Text(value)
        .foregroundStyle(StoryHomeColors.paper)
    }
  }

  private func loadProperty(_ pick: ResearchMapView.ParcelPick) async {
    guard let token = auth.accessToken else {
      status = "Sign in required."
      return
    }
    busy = true
    status = nil
    defer { busy = false }
    do {
      let payload = try await api.getProperty(
        accessToken: token,
        propId: pick.propId,
        nearLat: pick.latitude,
        nearLng: pick.longitude
      )
      property = payload.property
      if payload.property == nil {
        status = payload.error ?? "No property record for this parcel."
      }
    } catch {
      property = nil
      status = error.localizedDescription
    }
  }

  private func saveStudy() async {
    guard let token = auth.accessToken, let pick = selected else { return }
    busy = true
    status = nil
    defer { busy = false }
    do {
      // Study folders require a CAD source key (e.g. polk_cad), not a display name.
      let countySource = property?.source ?? "polk_cad"
      let folders = try await api.listStudyFolders(
        accessToken: token,
        countySource: countySource
      )
      let folder: StudyFolderDTO
      if let existing = folders.folders.first {
        folder = existing
      } else {
        let created = try await api.createStudyFolder(
          accessToken: token,
          name: "iPhone Market Studies",
          countySource: countySource
        )
        folder = created.folder
      }

      // Small square frame around the selected parcel — real save path, server recomputes analysis.
      let pad = 0.0008
      let ring: [(lng: Double, lat: Double)] = [
        (pick.longitude - pad, pick.latitude - pad),
        (pick.longitude + pad, pick.latitude - pad),
        (pick.longitude + pad, pick.latitude + pad),
        (pick.longitude - pad, pick.latitude + pad),
      ]
      let name = property?.situsAddress ?? "Parcel \(pick.propId)"
      let payload = try await api.saveMarketFrame(
        accessToken: token,
        request: SaveFrameRequest(
          folderId: folder.id,
          name: name,
          color: "#17335e",
          boundary: .polygon(ring),
          mapCenterLat: pick.latitude,
          mapCenterLng: pick.longitude,
          mapZoom: 15,
          researchMode: "general"
        )
      )
      savedFrameId = payload.frame?.id
      status = payload.frame == nil
        ? "Save returned no frame."
        : "Saved Market Study."
    } catch {
      status = error.localizedDescription
    }
  }

  private func reopenStudy() async {
    guard let token = auth.accessToken, let frameId = savedFrameId else { return }
    busy = true
    status = nil
    defer { busy = false }
    do {
      let payload = try await api.getMarketFrame(accessToken: token, frameId: frameId)
      guard let frame = payload.frame else {
        status = "Could not reopen study."
        return
      }
      if let lat = frame.mapCenterLat, let lng = frame.mapCenterLng {
        cameraFocus = .init(latitude: lat, longitude: lng, zoom: frame.mapZoom ?? 15)
      }
      status = "Reopened \(frame.name ?? "study")."
      selected = nil
    } catch {
      status = error.localizedDescription
    }
  }
}
