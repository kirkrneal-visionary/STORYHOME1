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
          StoryInitialsAvatar(initials: auth.initials, size: 32)
            .padding(6)
            .background(StoryHomeColors.env1.opacity(0.72))
            .clipShape(Circle())
        }
        .buttonStyle(.plain)
        .padding(.leading, 12)
        .padding(.top, 10)
        // Avoid lingering blue focus ring while the reveal opens.
        .simultaneousGesture(TapGesture().onEnded { UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil) })

        Spacer()

        HStack(spacing: 8) {
          ArchieMarkView(size: 22)
          Text("Archie")
            .font(StoryHomeType.cardTitle)
            .foregroundStyle(StoryHomeColors.paper)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(StoryHomeColors.env1.opacity(0.72))
        .clipShape(Capsule(style: .continuous))
        .padding(.top, 10)

        Spacer()
        Color.clear.frame(width: 44, height: 44)
          .padding(.trailing, 12)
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
        .presentationCornerRadius(StoryHomeRadius.sheet)
    }
  }

  private var researchSheet: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 18) {
        VStack(alignment: .leading, spacing: 6) {
          Text("PROPERTY")
            .font(StoryHomeType.monoSection)
            .tracking(1.4)
            .foregroundStyle(StoryHomeColors.gold)
          if let address = property?.situsAddress, !address.isEmpty {
            Text(address)
              .font(StoryHomeType.section)
              .foregroundStyle(StoryHomeColors.paper)
              .fixedSize(horizontal: false, vertical: true)
          } else {
            Text("Property")
              .font(StoryHomeType.section)
              .foregroundStyle(StoryHomeColors.paper)
          }
        }

        if let property {
          VStack(alignment: .leading, spacing: 14) {
            dataRow("Parcel", property.propId)
            if let owner = property.ownerName { dataRow("Owner", owner) }
            if let county = property.countyName { dataRow("County", county) }
            if let acres = property.acres {
              dataRow("Acres", String(format: "%.2f", acres))
            }
            if let value = property.marketValue {
              dataRow("Market value", value.formatted(.currency(code: "USD")))
            }
          }
        } else if busy {
          ProgressView()
            .tint(StoryHomeColors.gold)
            .padding(.vertical, 8)
        } else {
          Text(status ?? "Tap a parcel on the map.")
            .font(StoryHomeType.meta)
            .foregroundStyle(StoryHomeColors.muted)
        }

        if let status {
          Text(status)
            .font(StoryHomeType.meta)
            .foregroundStyle(StoryHomeColors.gold)
        }

        if auth.mayUseStoryProChrome {
          VStack(spacing: 10) {
            Button {
              Task { await saveStudy() }
            } label: {
              Text(busy ? "Working…" : "Save as Market Study")
                .font(StoryHomeType.control)
                .fontWeight(.bold)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 14)
                .background(StoryHomeColors.gold)
                .foregroundStyle(StoryHomeColors.navy)
                .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
            }
            .disabled(busy || selected == nil)

            if savedFrameId != nil {
              Button {
                Task { await reopenStudy() }
              } label: {
                Text("Reopen saved study")
                  .font(StoryHomeType.control)
                  .fontWeight(.semibold)
                  .frame(maxWidth: .infinity)
                  .padding(.vertical, 14)
                  .background(StoryHomeColors.navy)
                  .foregroundStyle(StoryHomeColors.gold)
                  .clipShape(RoundedRectangle(cornerRadius: StoryHomeRadius.md, style: .continuous))
              }
              .disabled(busy)
            }
          }
          .padding(.top, 4)
        } else {
          Text("Archie’s Intelligence needs a Story Pro account. The server enforces this — chrome alone does not grant access.")
            .font(StoryHomeType.meta)
            .foregroundStyle(StoryHomeColors.muted)
        }
      }
      .padding(.horizontal, 20)
      .padding(.top, 8)
      .padding(.bottom, 40)
    }
  }

  private func dataRow(_ label: String, _ value: String) -> some View {
    VStack(alignment: .leading, spacing: 3) {
      Text(label.uppercased())
        .font(StoryHomeType.propertyLabel)
        .tracking(0.6)
        .foregroundStyle(StoryHomeColors.muted)
      Text(value)
        .font(StoryHomeType.propertyValue)
        .foregroundStyle(StoryHomeColors.paper)
        .fixedSize(horizontal: false, vertical: true)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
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
