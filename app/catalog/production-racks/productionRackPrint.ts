import { productionFloorLabel } from '@/shared/constants/productionFloors';
import { ProductionRack } from '@/shared/services/phase3CatalogService';
import { RackPrintItem } from '@/shared/utils/qzRackPrint';

/** Label payload for QZ / browser rack printing — rack code + floor only (no shelf). */
export function productionRackPrintItem(rack: ProductionRack): RackPrintItem {
  const barcode = (rack.barcode || rack.code || '').trim();
  return {
    rackCode: rack.code,
    barcode,
    floor: productionFloorLabel(rack.floor) || rack.floor || '—',
    zone: rack.zone || '',
  };
}