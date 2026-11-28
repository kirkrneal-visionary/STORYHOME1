import Foundation

/// Calls Story Home `/api/*` with the Supabase access token.
/// Privileged ops stay on the server; this client never embeds a service-role key.
actor StoryHomeAPIClient {
  private let baseURL: URL
  private let session: URLSession

  init(baseURL: URL = AppConfig.apiBaseURL, session: URLSession = .shared) {
    self.baseURL = baseURL
    self.session = session
  }

  struct APIError: LocalizedError {
    let status: Int
    let message: String
    var errorDescription: String? { message }
  }

  func getProperty(
    accessToken: String,
    propId: String,
    nearLat: Double?,
    nearLng: Double?
  ) async throws -> PropertyPayload {
    var comps = URLComponents(
      url: baseURL.appendingPathComponent("api/shi/property"),
      resolvingAgainstBaseURL: false
    )!
    var items = [URLQueryItem(name: "propId", value: propId)]
    if let nearLat { items.append(.init(name: "nearLat", value: String(nearLat))) }
    if let nearLng { items.append(.init(name: "nearLng", value: String(nearLng))) }
    comps.queryItems = items
    return try await get(comps.url!, accessToken: accessToken)
  }

  func listStudyFolders(accessToken: String, countySource: String?) async throws -> FoldersPayload {
    var comps = URLComponents(
      url: baseURL.appendingPathComponent("api/shi/studies/folders"),
      resolvingAgainstBaseURL: false
    )!
    if let countySource, !countySource.isEmpty {
      comps.queryItems = [URLQueryItem(name: "countySource", value: countySource)]
    }
    return try await get(comps.url!, accessToken: accessToken)
  }

  func createStudyFolder(
    accessToken: String,
    name: String,
    countySource: String
  ) async throws -> FolderPayload {
    struct Body: Encodable {
      let name: String
      let countySource: String
    }
    return try await post(
      baseURL.appendingPathComponent("api/shi/studies/folders"),
      accessToken: accessToken,
      body: Body(name: name, countySource: countySource)
    )
  }

  func saveMarketFrame(
    accessToken: String,
    request: SaveFrameRequest
  ) async throws -> FramePayload {
    try await post(
      baseURL.appendingPathComponent("api/shi/studies/frames"),
      accessToken: accessToken,
      body: request
    )
  }

  func getMarketFrame(accessToken: String, frameId: String) async throws -> FramePayload {
    var comps = URLComponents(
      url: baseURL.appendingPathComponent("api/shi/studies/frames"),
      resolvingAgainstBaseURL: false
    )!
    comps.queryItems = [URLQueryItem(name: "frameId", value: frameId)]
    return try await get(comps.url!, accessToken: accessToken)
  }

  // MARK: - HTTP

  private func get<T: Decodable>(_ url: URL, accessToken: String) async throws -> T {
    var req = URLRequest(url: url)
    req.httpMethod = "GET"
    req.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
    req.setValue("application/json", forHTTPHeaderField: "Accept")
    return try await decode(req)
  }

  private func post<Body: Encodable, T: Decodable>(
    _ url: URL,
    accessToken: String,
    body: Body
  ) async throws -> T {
    var req = URLRequest(url: url)
    req.httpMethod = "POST"
    req.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
    req.setValue("application/json", forHTTPHeaderField: "Accept")
    req.setValue("application/json", forHTTPHeaderField: "Content-Type")
    // Origin omitted on purpose — server allows missing Origin for native clients.
    req.httpBody = try JSONEncoder().encode(body)
    return try await decode(req)
  }

  private func decode<T: Decodable>(_ request: URLRequest) async throws -> T {
    let (data, response) = try await session.data(for: request)
    guard let http = response as? HTTPURLResponse else {
      throw APIError(status: -1, message: "No HTTP response")
    }
    if !(200..<300).contains(http.statusCode) {
      let message = (try? JSONDecoder().decode(ErrorBody.self, from: data))?.error
        ?? String(data: data, encoding: .utf8)
        ?? "Request failed"
      throw APIError(status: http.statusCode, message: message)
    }
    return try JSONDecoder().decode(T.self, from: data)
  }
}

struct ErrorBody: Decodable {
  let error: String?
}

struct PropertyPayload: Decodable {
  let property: PropertyDTO?
  let error: String?
}

struct PropertyDTO: Decodable, Identifiable {
  var id: String { propId }
  let propId: String
  /// CAD source key (e.g. `polk_cad`) — required for study folders.
  let source: String?
  let ownerName: String?
  let situsAddress: String?
  let countyName: String?
  let acres: Double?
  let marketValue: Double?

  private enum CodingKeys: String, CodingKey {
    case propId, source, ownerName, situsAddress, countyName, acres, marketValue, legalAcreage
  }

  private enum Alt: String, CodingKey {
    case prop_id, owner_name, situs_address, county_name, market_value, legal_acreage
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    let alt = try decoder.container(keyedBy: Alt.self)
    // Server property JSON uses camelCase (`ShiPropertyDetail`); tolerate snake_case.
    propId = try c.decodeIfPresent(String.self, forKey: .propId)
      ?? alt.decodeIfPresent(String.self, forKey: .prop_id)
      ?? "unknown"
    source = try c.decodeIfPresent(String.self, forKey: .source)
    ownerName = try c.decodeIfPresent(String.self, forKey: .ownerName)
      ?? alt.decodeIfPresent(String.self, forKey: .owner_name)
    situsAddress = try c.decodeIfPresent(String.self, forKey: .situsAddress)
      ?? alt.decodeIfPresent(String.self, forKey: .situs_address)
    countyName = try c.decodeIfPresent(String.self, forKey: .countyName)
      ?? alt.decodeIfPresent(String.self, forKey: .county_name)
    acres = try c.decodeIfPresent(Double.self, forKey: .legalAcreage)
      ?? c.decodeIfPresent(Double.self, forKey: .acres)
      ?? alt.decodeIfPresent(Double.self, forKey: .legal_acreage)
    marketValue = try c.decodeIfPresent(Double.self, forKey: .marketValue)
      ?? alt.decodeIfPresent(Double.self, forKey: .market_value)
  }
}

struct FoldersPayload: Decodable {
  let folders: [StudyFolderDTO]
}

struct FolderPayload: Decodable {
  let folder: StudyFolderDTO
}

struct StudyFolderDTO: Decodable, Identifiable {
  let id: String
  let name: String?
  let countySource: String?

  enum CodingKeys: String, CodingKey {
    case id, name, countySource, county_source
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    id = try c.decode(String.self, forKey: .id)
    name = try c.decodeIfPresent(String.self, forKey: .name)
    countySource = try c.decodeIfPresent(String.self, forKey: .countySource)
      ?? c.decodeIfPresent(String.self, forKey: .county_source)
  }
}

struct FramePayload: Decodable {
  let frame: MarketFrameDTO?
}

struct MarketFrameDTO: Decodable, Identifiable {
  let id: String
  let name: String?
  let folderId: String?
  let mapCenterLat: Double?
  let mapCenterLng: Double?
  let mapZoom: Double?

  enum CodingKeys: String, CodingKey {
    case id, name, folderId, folder_id
    case mapCenterLat, map_center_lat
    case mapCenterLng, map_center_lng
    case mapZoom, map_zoom
  }

  init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    id = try c.decode(String.self, forKey: .id)
    name = try c.decodeIfPresent(String.self, forKey: .name)
    folderId = try c.decodeIfPresent(String.self, forKey: .folderId)
      ?? c.decodeIfPresent(String.self, forKey: .folder_id)
    mapCenterLat = try c.decodeIfPresent(Double.self, forKey: .mapCenterLat)
      ?? c.decodeIfPresent(Double.self, forKey: .map_center_lat)
    mapCenterLng = try c.decodeIfPresent(Double.self, forKey: .mapCenterLng)
      ?? c.decodeIfPresent(Double.self, forKey: .map_center_lng)
    mapZoom = try c.decodeIfPresent(Double.self, forKey: .mapZoom)
      ?? c.decodeIfPresent(Double.self, forKey: .map_zoom)
  }
}

struct SaveFrameRequest: Encodable {
  let folderId: String
  let name: String
  let color: String
  let boundary: DrawnBoundary
  let mapCenterLat: Double?
  let mapCenterLng: Double?
  let mapZoom: Double?
  let researchMode: String?
}

/// Matches `src/lib/geo.ts` DrawnBoundary — not GeoJSON.
struct DrawnBoundary: Encodable {
  let type: String
  let points: [LatLngDTO]?

  static func polygon(_ points: [(lng: Double, lat: Double)]) -> DrawnBoundary {
    DrawnBoundary(
      type: "polygon",
      points: points.map { LatLngDTO(lat: $0.lat, lng: $0.lng) }
    )
  }
}

struct LatLngDTO: Encodable {
  let lat: Double
  let lng: Double
}
