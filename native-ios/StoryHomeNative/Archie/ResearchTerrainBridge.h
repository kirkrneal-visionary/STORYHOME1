#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/// Applies MapLibre DEM mesh terrain without compiling against MLNTerrain headers.
/// Uses Avaris/terrain builds: `-[MLNMapView setTerrainWithSourceIdentifier:exaggeration:]`
/// and `style.terrain` when present. Returns YES when the style reports a terrain object.
/// Pass the live `MLNMapView` instance as `mapView`.
FOUNDATION_EXPORT BOOL SHResearchApplyTerrain(
  id mapView,
  NSString *sourceIdentifier,
  double exaggeration
);

FOUNDATION_EXPORT void SHResearchClearTerrain(id mapView);

FOUNDATION_EXPORT BOOL SHResearchTerrainIsActive(id mapView);

NS_ASSUME_NONNULL_END
