import { useEffect, useState } from "react";
import { getPathaoAreasAction, getPathaoCitiesAction, getPathaoZonesAction } from "@/lib/actions/pathao";
import type { PathaoLocation, PathaoResult } from "@/models/pathao";

const FAILED: PathaoResult<PathaoLocation[]> = { ok: false, error: "Couldn't load the list from Pathao." };

// null while loading.
export function usePathaoCities() {
  const [result, setResult] = useState<PathaoResult<PathaoLocation[]> | null>(null);

  useEffect(() => {
    let active = true;
    getPathaoCitiesAction()
      .catch(() => FAILED)
      .then((next) => {
        if (active) setResult(next);
      });
    return () => {
      active = false;
    };
  }, []);

  return result;
}

// null while loading, or until a city is chosen.
export function usePathaoZones(cityId: number | null) {
  const [loaded, setLoaded] = useState<{ cityId: number; result: PathaoResult<PathaoLocation[]> } | null>(null);

  useEffect(() => {
    if (cityId === null) return;
    let active = true;
    getPathaoZonesAction(cityId)
      .catch(() => FAILED)
      .then((result) => {
        if (active) setLoaded({ cityId, result });
      });
    return () => {
      active = false;
    };
  }, [cityId]);

  return loaded?.cityId === cityId ? loaded.result : null;
}

// null while loading, or until a zone is chosen.
export function usePathaoAreas(zoneId: number | null) {
  const [loaded, setLoaded] = useState<{ zoneId: number; result: PathaoResult<PathaoLocation[]> } | null>(null);

  useEffect(() => {
    if (zoneId === null) return;
    let active = true;
    getPathaoAreasAction(zoneId)
      .catch(() => FAILED)
      .then((result) => {
        if (active) setLoaded({ zoneId, result });
      });
    return () => {
      active = false;
    };
  }, [zoneId]);

  return loaded?.zoneId === zoneId ? loaded.result : null;
}
