"use client";

import { useId } from "react";
import { SearchCombobox } from "@/components/ui/search-combobox";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { usePathaoAreas, usePathaoCities, usePathaoZones } from "@/hooks/queries/use-pathao-locations";
import { PICKER_PAGE_SIZE } from "@/lib/helpers/picker-page";
import type { OrderRecipientState } from "@/hooks/use-order-recipient";
import type { PathaoLocation, PathaoResult } from "@/models/pathao";
import type { PickerPage } from "@/models/picker";

// The saved choice stays listed while the list loads, or if it can't be loaded.
function options(result: PathaoResult<PathaoLocation[]> | null, id: number | null, name: string | null): PathaoLocation[] {
  const list = result?.ok ? result.data : [];
  if (id === null || list.some((x) => x.id === id)) return list;
  return [{ id, name: name ?? String(id) }, ...list];
}

function locationPage(list: PathaoLocation[], search: string, page: number): PickerPage<PathaoLocation> {
  const query = search.trim().toLowerCase();
  const matches = query ? list.filter((location) => location.name.toLowerCase().includes(query)) : list;
  const start = (page - 1) * PICKER_PAGE_SIZE;
  return { rows: matches.slice(start, start + PICKER_PAGE_SIZE), hasMore: start + PICKER_PAGE_SIZE < matches.length };
}

function LocationSelect({
  label,
  placeholder,
  searchPlaceholder,
  loadingText,
  result,
  value,
  valueName,
  disabled,
  onPick,
}: {
  label: string;
  placeholder: string;
  searchPlaceholder: string;
  loadingText: string;
  result: PathaoResult<PathaoLocation[]> | null;
  value: number | null;
  valueName: string | null;
  disabled?: boolean;
  onPick: (location: PathaoLocation | null) => void;
}) {
  const id = useId();
  const list = options(result, value, valueName);
  const selected = value === null ? null : (list.find((location) => location.id === value) ?? { id: value, name: valueName ?? String(value) });
  const loading = result === null;

  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <SearchCombobox
        id={id}
        value={selected}
        onChange={onPick}
        search={(text, page) => Promise.resolve(locationPage(list, text, page))}
        getKey={(location) => String(location.id)}
        renderValue={(location) => location.name}
        renderOption={(location) => <div className="truncate">{location.name}</div>}
        placeholder={placeholder}
        searchPlaceholder={searchPlaceholder}
        emptyText="No locations found."
        noneLabel={loading ? loadingText : placeholder}
        disabled={disabled || loading}
      />
      {result && !result.ok && <FieldError>{result.error}</FieldError>}
    </Field>
  );
}

export function OrderLocationFields({ recipient }: { recipient: OrderRecipientState }) {
  const { cityId, cityName, zoneId, zoneName, areaId, areaName } = recipient.value;
  const cities = usePathaoCities();
  const zones = usePathaoZones(cityId);
  const areas = usePathaoAreas(zoneId);

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <div>
        <LocationSelect
          label="City"
          placeholder="Select city"
          searchPlaceholder="Search city…"
          loadingText="Loading cities…"
          result={cities}
          value={cityId}
          valueName={cityName}
          onPick={(city) =>
            recipient.update({
              cityId: city?.id ?? null,
              cityName: city?.name ?? null,
              zoneId: null,
              zoneName: null,
              areaId: null,
              areaName: null,
            })
          }
        />
      </div>
      <div>
        <LocationSelect
          label="Zone"
          placeholder="Select zone"
          searchPlaceholder="Search zone…"
          loadingText="Loading zones…"
          result={zones}
          value={zoneId}
          valueName={zoneName}
          disabled={cityId === null}
          onPick={(zone) =>
            recipient.update({
              zoneId: zone?.id ?? null,
              zoneName: zone?.name ?? null,
              areaId: null,
              areaName: null,
            })
          }
        />
        {cityId === null && <FieldDescription>Choose a city first.</FieldDescription>}
      </div>
      <div>
        <LocationSelect
          label="Area"
          placeholder="Select area"
          searchPlaceholder="Search area…"
          loadingText="Loading areas…"
          result={areas}
          value={areaId}
          valueName={areaName}
          disabled={zoneId === null}
          onPick={(area) => recipient.update({ areaId: area?.id ?? null, areaName: area?.name ?? null })}
        />
        {zoneId === null && <FieldDescription>Choose a zone first.</FieldDescription>}
      </div>
    </div>
  );
}
