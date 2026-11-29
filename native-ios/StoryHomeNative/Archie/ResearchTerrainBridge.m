#import "ResearchTerrainBridge.h"
#import <objc/message.h>
#import <objc/runtime.h>

static id SHStyleTerrain(id mapView) {
  id style = [mapView valueForKey:@"style"];
  if (style == nil) {
    return nil;
  }
  if (![style respondsToSelector:NSSelectorFromString(@"terrain")]) {
    return nil;
  }
  return [style valueForKey:@"terrain"];
}

BOOL SHResearchApplyTerrain(
  id mapView,
  NSString *sourceIdentifier,
  double exaggeration
) {
  if (mapView == nil || sourceIdentifier.length == 0) {
    return NO;
  }

  // Preferred Avaris / terrain-3d API on MLNMapView.
  SEL mapSel = NSSelectorFromString(@"setTerrainWithSourceIdentifier:exaggeration:");
  if ([mapView respondsToSelector:mapSel]) {
    NSMethodSignature *sig = [mapView methodSignatureForSelector:mapSel];
    if (sig != nil) {
      NSInvocation *inv = [NSInvocation invocationWithMethodSignature:sig];
      [inv setSelector:mapSel];
      [inv setTarget:mapView];
      NSString *sid = sourceIdentifier;
      [inv setArgument:&sid atIndex:2];
      [inv setArgument:&exaggeration atIndex:3];
      [inv invoke];
      return SHStyleTerrain(mapView) != nil;
    }
  }

  // Fallback: MLNTerrain(source, exaggeration) → style.terrain =
  Class terrainClass = NSClassFromString(@"MLNTerrain");
  if (terrainClass == Nil) {
    return NO;
  }

  id terrain = nil;
  SEL init2 = NSSelectorFromString(@"initWithSourceIdentifier:exaggeration:");
  if ([terrainClass instancesRespondToSelector:init2]) {
    id allocated = ((id (*)(id, SEL))objc_msgSend)(terrainClass, NSSelectorFromString(@"alloc"));
    NSMethodSignature *sig = [terrainClass instanceMethodSignatureForSelector:init2];
    if (allocated != nil && sig != nil) {
      NSInvocation *inv = [NSInvocation invocationWithMethodSignature:sig];
      [inv setSelector:init2];
      [inv setTarget:allocated];
      NSString *sid = sourceIdentifier;
      [inv setArgument:&sid atIndex:2];
      [inv setArgument:&exaggeration atIndex:3];
      [inv invoke];
      void *ret = NULL;
      [inv getReturnValue:&ret];
      terrain = (__bridge id)ret;
    }
  } else {
    SEL init1 = NSSelectorFromString(@"initWithSourceIdentifier:");
    if ([terrainClass instancesRespondToSelector:init1]) {
      id allocated = ((id (*)(id, SEL))objc_msgSend)(terrainClass, NSSelectorFromString(@"alloc"));
      terrain = ((id (*)(id, SEL, id))objc_msgSend)(allocated, init1, sourceIdentifier);
      SEL setEx = NSSelectorFromString(@"setExaggeration:");
      if ([terrain respondsToSelector:setEx]) {
        NSMethodSignature *sig = [terrain methodSignatureForSelector:setEx];
        if (sig != nil && sig.numberOfArguments >= 3) {
          const char *type = [sig getArgumentTypeAtIndex:2];
          NSInvocation *inv = [NSInvocation invocationWithMethodSignature:sig];
          [inv setSelector:setEx];
          [inv setTarget:terrain];
          // Prefer primitive double; NSExpression was wrong for Avaris MLNTerrain.
          if (type != NULL && type[0] != '@') {
            [inv setArgument:&exaggeration atIndex:2];
            [inv invoke];
          }
        }
      }
    }
  }

  if (terrain == nil) {
    return NO;
  }

  id style = [mapView valueForKey:@"style"];
  if (style == nil) {
    return NO;
  }

  SEL setTerrain = NSSelectorFromString(@"setTerrain:");
  if ([style respondsToSelector:setTerrain]) {
    ((void (*)(id, SEL, id))objc_msgSend)(style, setTerrain, terrain);
    return SHStyleTerrain(mapView) != nil;
  }

  if ([style respondsToSelector:NSSelectorFromString(@"setValue:forKey:")]) {
    [style setValue:terrain forKey:@"terrain"];
    return SHStyleTerrain(mapView) != nil;
  }

  return NO;
}

void SHResearchClearTerrain(id mapView) {
  if (mapView == nil) {
    return;
  }

  SEL mapSel = NSSelectorFromString(@"setTerrainWithSourceIdentifier:exaggeration:");
  if ([mapView respondsToSelector:mapSel]) {
    NSMethodSignature *sig = [mapView methodSignatureForSelector:mapSel];
    if (sig != nil) {
      NSInvocation *inv = [NSInvocation invocationWithMethodSignature:sig];
      [inv setSelector:mapSel];
      [inv setTarget:mapView];
      NSString *sid = nil;
      double exaggeration = 1.0;
      [inv setArgument:&sid atIndex:2];
      [inv setArgument:&exaggeration atIndex:3];
      [inv invoke];
      return;
    }
  }

  id style = [mapView valueForKey:@"style"];
  if (style == nil) {
    return;
  }
  SEL setTerrain = NSSelectorFromString(@"setTerrain:");
  if ([style respondsToSelector:setTerrain]) {
    ((void (*)(id, SEL, id))objc_msgSend)(style, setTerrain, nil);
  } else if ([style respondsToSelector:NSSelectorFromString(@"setValue:forKey:")]) {
    [style setValue:nil forKey:@"terrain"];
  }
}

BOOL SHResearchTerrainIsActive(id mapView) {
  return SHStyleTerrain(mapView) != nil;
}
