"use client"
import React, { useState, useEffect, useRef } from 'react';
import Seo from '@/shared/layout-components/seo/seo';
import Link from 'next/link';
import axios from 'axios';
import * as XLSX from 'xlsx';
import { saveAs } from 'file-saver';
import { API_BASE_URL } from '@/shared/data/utilities/api';
import { toast, Toaster } from 'react-hot-toast';
import HelpIcon from '@/shared/components/HelpIcon';
import { useSelector } from 'react-redux';
import { isDesignUser, isProductionUser, isFinalUser, isSharedItemAttribute, shouldShowAttribute, shouldShowAttributeForFinal } from '@/shared/utils/userUtils';
import fabricCatalogService, { FabricCatalog } from '@/shared/services/fabricCatalogService';
import { metresFromPiecesPerMeter } from '@/app/catalog/items/components/ProductBomShared';
import { excelBlobWithDropdowns, type ExcelDropdown } from '@/app/catalog/items/components/itemExcelDropdowns';
import { defaultProcessesForType, itemProcessRoute, sameProcessSequence } from '@/app/catalog/items/components/itemProcessRoutes';
import { appendItemDetailSheets, itemWorkbookDropdowns } from '@/app/catalog/items/components/itemExcelSheets';
import {
  attachProductIdsByMaterialCode,
  cellText,
  duplicateMaterialCodeErrors,
  excelCell,
  readExcelSheet,
  readFabricBom,
  readItemAttributes,
  readPackagingBom,
  readProcesses,
  validateItemSelects,
} from '@/app/catalog/items/components/itemExcelImport';
import { highestStyleCodeIndex, parseSortNo, sortByStyleSortNo, storedItemStyleSort } from '@/app/catalog/items/components/itemStyleSort';
import {
  loadItemExcelMasters,
  productSheetDropdowns,
  bomSheetDropdowns,
  packagingSheetDropdowns,
  processSheetDropdowns,
  attributeSheetDropdowns,
  styleSheetDropdowns,
  nameToId,
  PRODUCTION_TYPE_OPTIONS,
  PIECES_PER_CUT_OPTIONS,
  type ItemExcelMasters,
} from '@/app/catalog/items/components/itemExcelMasters';
import { styleCodeService } from '@/shared/services/styleCodeService';
import productService, { ProductBulkRow } from '@/shared/services/productService';
import { useCatalogCrud } from '@/shared/hooks/useCatalogCrud';
import CatalogPageSizeSelect from '@/shared/components/catalog/CatalogPageSizeSelect';
import CatalogRowActions from '@/shared/components/catalog/CatalogRowActions';
import { UiButton, UiIconButton, UiSearchInput, UiPagination, UiListLoading, UiListEmpty } from '@/shared/components/ui';

interface StyleCode {
  styleCode?: string;
  sortNo?: number | null;
  eanCode?: string;
  mrp?: number;
  id?: string;
  styleCodeId?: string;
}

interface Product {
  id: string;
  name: string;
  softwareCode: string;
  internalCode: string;
  articleName?: string;
  knittingCode?: string;
  materialCode?: string;
  vendorCode: string;
  vendorName?: string;
  piecesPerCut?: 3 | 4;
  factoryCode: string;
  hsnCode?: string;
  gst?: string;
  productionType?: string;
  styleCode: string;
  eanCode: string;
  description: string;
  category: string | { id: string; name: string; parent?: string; sortOrder?: number; status?: string; description?: string };
  status: string;
  createdAt?: string;
  updatedAt?: string;
  attributes?: Record<string, string>;
  bom?: ProductBOM[];
  rawMaterials?: Array<{ rawMaterialId?: string; quantity?: number; unitCost?: number }>;
  processes?: ProductProcess[];
  styleCodes?: StyleCode[];
  styleCodeSorts?: Array<{ styleCode?: string; styleCodeId?: string; sortNo?: number | null }>;
}

interface ProductsResponse {
  results: Product[];
  page: number;
  limit: number;
  totalPages: number;
  totalResults: number;
}

interface ProductBOM {
  _id?: string;
  fabricCatalogId?: string | { id?: string; _id?: string; fabricSortNo?: string };
  fabricName?: string;
  yarnCatalogId?: string;
  yarnName?: string;
  quantity: number;
  unitCost?: number;
  piecesPerMeter?: number;
  sizeLabel?: string;
  uom?: string;
}

/**
 * Catalog id from a BOM fabric cell that may be a string or a populated document.
 */
function bomFabricId(value: ProductBOM['fabricCatalogId']): string {
  if (value == null || value === '') return '';
  if (typeof value === 'object') return String(value.id || value._id || '');
  return String(value);
}

interface ProductProcess {
  _id?: string;
  processId?: string;
  process?: string;
  sequence?: number;
}

const API_ENDPOINTS = {
  products: `${API_BASE_URL}/products`,
  categories: `${API_BASE_URL}/categories`
};

const ProductListPage = () => {
  const { user } = useSelector((state: any) => state.auth);
  const { canCreate, canUpdate, canDelete, canImport, guardDelete } = useCatalogCrud('items');
  const isDesign = isDesignUser(user);
  const isProduction = isProductionUser(user);
  const isFinal = isFinalUser(user);
  
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [totalResults, setTotalResults] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [styleCodeSearch, setStyleCodeSearch] = useState('');
  const [selectedProducts, setSelectedProducts] = useState<string[]>([]);
  const [selectAll, setSelectAll] = useState(false);
  const [importProgress, setImportProgress] = useState<number | null>(null);
  const [exportProgress, setExportProgress] = useState<number | null>(null);
  const [categories, setCategories] = useState<Array<{id: string, name: string}>>([]);
  /**
   * Loads Excel dropdown masters and keeps only attributes visible for this role.
   */
  const getExcelMasters = async (): Promise<ItemExcelMasters> => {
    const masters = await loadItemExcelMasters(true);
    const attributes = masters.attributes.filter((attr) => {
      if (isProduction) return isSharedItemAttribute(attr.name);
      if (isFinal) return shouldShowAttributeForFinal(attr.name, isFinal);
      if (isDesign) return shouldShowAttribute(attr.name, isDesign);
      return true;
    });
    return { ...masters, attributes };
  };

  /**
   * Excel columns for the current role, including attribute columns from masters.
   * @param masters - Loaded Excel masters
   */
  const getAllowedFields = (masters: ItemExcelMasters) => {
    const attributeFields = masters.attributes.map((attr) => attr.name);
    if (isProduction) {
      return ['ID', 'Material Code', 'Production Type', 'Factory Code', 'Fabric Sort No', 'Size', 'UOM', 'Pcs per meter', ...attributeFields];
    }
    if (isFinal) {
      return ['ID', 'Material Code', 'Production Type', 'Factory Code', 'Description', ...attributeFields];
    }
    if (isDesign) {
      return [
        'ID',
        'Material Code',
        'Name',
        'Category',
        'Software Code',
        'Vendor Code',
        'Pieces per Cut',
        'HSN Code',
        'GST',
        ...attributeFields,
      ];
    }
    return [
      'ID',
      'Material Code',
      'Name',
      'Category',
      'Software Code',
      'Vendor Code',
      'Pieces per Cut',
      'HSN Code',
      'GST',
      'Production Type',
      'Factory Code',
      'Description',
      'Fabric Sort No',
      'Size',
      'UOM',
      'Pcs per meter',
      ...attributeFields,
    ];
  };
  const [showMoreExports, setShowMoreExports] = useState(false);
  const [selectedProductStyleCodes, setSelectedProductStyleCodes] = useState<StyleCode[]>([]);
  const [isStyleCodesModalOpen, setIsStyleCodesModalOpen] = useState(false);
  const [selectedProductName, setSelectedProductName] = useState('');
  const [styleCodeLookup, setStyleCodeLookup] = useState<Array<{ id: string; styleCode: string; sortNo?: number | null; eanCode: string; mrp: number }>>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const attributesFileInputRef = useRef<HTMLInputElement>(null);
  const bomFileInputRef = useRef<HTMLInputElement>(null);
  const processesFileInputRef = useRef<HTMLInputElement>(null);
  const styleCodesFileInputRef = useRef<HTMLInputElement>(null);
  const processExcelFileInputRef = useRef<HTMLInputElement>(null);
  const fetchGenerationRef = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchProducts(controller.signal);
    fetchCategories();
    return () => controller.abort();
  }, [currentPage, itemsPerPage, searchQuery, styleCodeSearch]);

  // Fetch style codes once for resolving IDs in modal/export
  useEffect(() => {
    styleCodeService.list({ limit: 5000, sortBy: 'sortNo:asc,styleCode:asc' }).then((res: any) => {
      const list = res?.results ?? res ?? [];
      setStyleCodeLookup(Array.isArray(list) ? list.map((sc: any) => ({
        id: sc.id ?? sc._id ?? '',
        styleCode: sc.styleCode ?? '',
        sortNo: sc.sortNo ?? 1,
        eanCode: sc.eanCode ?? '',
        mrp: sc.mrp ?? 0
      })) : []);
    }).catch(() => setStyleCodeLookup([]));
  }, []);

  const isRequestCancelled = (error: unknown, signal?: AbortSignal) => {
    if (signal?.aborted) return true;
    if (!axios.isAxiosError(error)) return false;
    return error.code === 'ERR_CANCELED' || error.message === 'canceled';
  };

  const fetchProducts = async (signal?: AbortSignal) => {
    const generation = ++fetchGenerationRef.current;
    setIsLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(currentPage),
        limit: String(itemsPerPage),
      });
      if (searchQuery.trim()) params.set('search', searchQuery.trim());
      if (styleCodeSearch.trim()) params.set('styleCode', styleCodeSearch.trim());
      const response = await axios.get(`${API_ENDPOINTS.products}?${params.toString()}`, { signal });
      const data = response.data as ProductsResponse;

      if (generation !== fetchGenerationRef.current) return;

      setProducts(data.results ?? []);
      setTotalPages(data.totalPages ?? 1);
      setTotalResults(data.totalResults ?? 0);
    } catch (error) {
      if (isRequestCancelled(error, signal) || generation !== fetchGenerationRef.current) return;
      console.error('Error fetching products:', error);
      toast.error('Error fetching products. Please try again.');
    } finally {
      if (generation === fetchGenerationRef.current && !signal?.aborted) {
        setIsLoading(false);
      }
    }
  };

  const fetchCategories = async () => {
    try {
      const response = await axios.get(API_ENDPOINTS.categories);
      const data = response.data;
      setCategories(data.results || data);
    } catch (error) {
      console.error('Error fetching categories:', error);
    }
  };

  const getCategoryName = (categoryId: string | any) => {
    // Handle case where categoryId might be an object
    if (typeof categoryId === 'object' && categoryId !== null) {
      return categoryId.name || 'Unknown Category';
    }
    
    // Handle string case
    if (typeof categoryId === 'string') {
      const category = categories.find(cat => cat.id === categoryId);
      return category ? category.name : categoryId;
    }
    
    return 'Unknown Category';
  };

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
  };

  const handleSelectAll = () => {
    if (selectAll) {
      setSelectedProducts([]);
    } else {
      setSelectedProducts(products.map(p => p.id));
    }
    setSelectAll(!selectAll);
  };

  const handleProductSelect = (productId: string) => {
    if (selectedProducts.includes(productId)) {
      setSelectedProducts(selectedProducts.filter(id => id !== productId));
    } else {
      setSelectedProducts([...selectedProducts, productId]);
    }
  };

  const handleViewStyleCodes = async (product: Product) => {
    const raw = product.styleCodes || [];
    const getIdFromItem = (item: any): string => {
      if (typeof item === 'string') return item.trim();
      if (item && typeof item === 'object') return String(item.styleCodeId ?? item.id ?? item._id ?? '').trim();
      return '';
    };

    // Collect IDs that need resolving
    const ids = raw.map(getIdFromItem).filter(Boolean);
    const lookupById = new Map(styleCodeLookup.map((sc) => [sc.id, sc]));
    const missingIds = Array.from(new Set(ids.filter((id) => !lookupById.has(id))));

    // Resolve missing IDs on-demand so modal doesn't show blanks
    if (missingIds.length > 0) {
      try {
        const fetched = await Promise.all(
          missingIds.map((id) =>
            styleCodeService
              .get(id)
              .then((sc) => ({ id: sc.id, styleCode: sc.styleCode ?? '', eanCode: sc.eanCode ?? '', mrp: sc.mrp ?? 0 }))
              .catch(() => null)
          )
        );
        const ok = fetched.filter((x): x is NonNullable<typeof x> => !!x && !!x.id);
        if (ok.length > 0) {
          setStyleCodeLookup((prev) => {
            const prevById = new Map(prev.map((p) => [p.id, p]));
            ok.forEach((sc) => prevById.set(sc.id, sc));
            return Array.from(prevById.values());
          });
          ok.forEach((sc) => lookupById.set(sc.id, sc));
        }
      } catch (e) {
        console.error('Failed to resolve style codes', e);
      }
    }

    const resolved: StyleCode[] = raw.map((item: any, index: number) => {
      const id = getIdFromItem(item);
      const found = id ? lookupById.get(id) : undefined;
      const sortNo = storedItemStyleSort(product.styleCodeSorts, id) ?? index + 1;
      // Already has full fields
      if (item && typeof item === 'object' && (item.styleCode != null || item.eanCode != null || item.mrp != null)) {
        return {
          styleCode: item.styleCode ?? '',
          sortNo,
          eanCode: item.eanCode ?? '',
          mrp: item.mrp ?? 0,
        };
      }
      return found
        ? { styleCode: found.styleCode, sortNo, eanCode: found.eanCode, mrp: found.mrp }
        : { styleCode: id ? `(ID: ${id})` : '', sortNo, eanCode: '', mrp: 0 };
    });

    setSelectedProductStyleCodes(sortByStyleSortNo(resolved));
    setSelectedProductName(product.name);
    setIsStyleCodesModalOpen(true);
  };

  const handleCloseStyleCodesModal = () => {
    setIsStyleCodesModalOpen(false);
    setSelectedProductStyleCodes([]);
    setSelectedProductName('');
  };

  // Helper function to gradually increase progress during async operations
  const animateProgress = (start: number, end: number, duration: number = 800) => {
    const steps = 15;
    const increment = (end - start) / steps;
    const interval = duration / steps;
    let current = start;
    let step = 0;

    const timer = setInterval(() => {
      step++;
      current = Math.min(start + (increment * step), end);
      setExportProgress(Math.round(current));
      
      if (step >= steps || current >= end) {
        clearInterval(timer);
        setExportProgress(Math.round(end));
      }
    }, interval);

    return timer;
  };

  const handleBulkDelete = async () => {
    if (!guardDelete()) return;
    if (selectedProducts.length === 0) return;
    if (!window.confirm(`Are you sure you want to delete ${selectedProducts.length} selected product(s)?`)) return;
    toast.loading('Deleting selected products...');
    try {
      await Promise.all(selectedProducts.map(id => axios.delete(`${API_ENDPOINTS.products}/${id}`)));
      toast.dismiss();
      toast.success('Selected products deleted successfully');
      setSelectedProducts([]);
      setSelectAll(false);
      fetchProducts();
    } catch (error) {
      toast.dismiss();
      toast.error('Failed to delete selected products');
    }
  };

  const handleDelete = async (id: string) => {
    if (!guardDelete()) return;
    if (!confirm('Are you sure you want to delete this product?')) return;
    toast.loading('Deleting product...');
    try {
      await axios.delete(`${API_ENDPOINTS.products}/${id}`);
      toast.dismiss();
      toast.success('Product deleted successfully');
      fetchProducts();
    } catch (error) {
      toast.dismiss();
      toast.error('Error deleting product. Please try again.');
    }
  };

  /**
   * Required Excel fields for create/update guidance — matches UI validation (vendor code optional).
   */
  const getRequiredFields = () => {
    if (isProduction) return 'Material Code, Production Type (Factory Code optional)';
    if (isFinal) return 'Material Code, Production Type (Factory Code, Description and Style Codes optional)';
    if (isDesign) return 'Material Code, Category (Name and Vendor Code optional)';
    return 'Material Code, Category, Production Type (Name, Factory Code, Vendor Code and Style Codes optional)';
  };

  // Helper: resolve style code item to ID (product.styleCodes can be ID strings or objects)
  const getStyleCodeId = (item: any, lookup: Array<{ id: string; styleCode: string; eanCode: string; mrp: number }>): string => {
    if (typeof item === 'string' && item.trim()) return item.trim();
    const id = item?.id ?? item?.styleCodeId ?? item?._id;
    if (id) return String(id);
    const code = item?.styleCode?.toString().trim();
    if (code) {
      const found = lookup.find(sc => sc.styleCode === code || sc.id === code);
      if (found) return found.id;
    }
    return '';
  };

  // Helper function to build export data object with only allowed fields
  const buildExportData = (
    product: Product,
    categoryNameMapping: Record<string, string>,
    masters: ItemExcelMasters,
    options?: { styleCodeLookup: Array<{ id: string; styleCode: string; sortNo?: number | null; eanCode: string; mrp: number }>; attributeValueIdToName: Record<string, string> }
  ) => {
    const allowedFields = getAllowedFields(masters);
    const exportObj: Record<string, any> = {};
    const lookup = options?.styleCodeLookup ?? [];
    const attrValueToName = options?.attributeValueIdToName ?? {};
    const fabric = product.bom?.[0];
    const fabricRef = fabric?.fabricCatalogId;
    const fabricId = bomFabricId(fabricRef) || String(fabric?.yarnCatalogId || '');
    const fabricSort = fabricRef && typeof fabricRef === 'object' && fabricRef.fabricSortNo
      ? fabricRef.fabricSortNo
      : masters.fabrics.find((f) => f.id === fabricId)?.name || '';
    const fabricPieces = fabric?.piecesPerMeter && fabric.piecesPerMeter > 0
      ? fabric.piecesPerMeter
      : fabric?.quantity && fabric.quantity > 0
        ? Number((1 / fabric.quantity).toFixed(6))
        : '';

    allowedFields.forEach(field => {
      switch(field) {
        case 'ID':
          exportObj['ID'] = product.id;
          break;
        case 'Fabric Sort No':
          exportObj['Fabric Sort No'] = fabricSort;
          break;
        case 'Size':
          exportObj['Size'] = fabric?.sizeLabel || '';
          break;
        case 'UOM':
          exportObj['UOM'] = fabric ? (fabric.uom || 'CM') : '';
          break;
        case 'Pcs per meter':
          exportObj['Pcs per meter'] = fabricPieces;
          break;
        case 'Name':
          exportObj['Name'] = product.name;
          break;
        case 'Category': {
          const categoryId = typeof product.category === 'object' && product.category !== null 
            ? product.category.id 
            : product.category;
          exportObj['Category'] = categoryId ? (categoryNameMapping[categoryId] || getCategoryName(categoryId)) : '';
          break;
        }
        case 'Software Code':
          exportObj['Software Code'] = product.softwareCode;
          break;
        case 'Vendor Code':
          exportObj['Vendor Code'] = product.vendorCode || '';
          break;
        case 'Pieces per Cut':
          exportObj['Pieces per Cut'] = product.piecesPerCut === 4 ? 4 : 3;
          break;
        case 'HSN Code':
          exportObj['HSN Code'] = product.hsnCode || '';
          break;
        case 'GST':
          exportObj['GST'] = product.gst || '';
          break;
        case 'Production Type':
          exportObj['Production Type'] = product.productionType || 'normal';
          break;
        case 'Factory Code':
          exportObj['Factory Code'] = product.factoryCode || '';
          break;
        case 'Description':
          exportObj['Description'] = product.description || '';
          break;
        default: {
          const attrKey = product.attributes && Object.keys(product.attributes).find(k => k.toLowerCase() === field.toLowerCase());
          const attrVal = attrKey ? product.attributes![attrKey] : '';
          exportObj[field] = (attrVal && attrValueToName[attrVal]) ? attrValueToName[attrVal] : (attrVal || '');
          break;
        }
        case 'Material Code': {
          const stored = product.materialCode || '';
          const materialKey = !stored && product.attributes
            ? Object.keys(product.attributes).find(k => k.toLowerCase() === 'material code')
            : '';
          const materialVal = stored || (materialKey ? product.attributes![materialKey] : '');
          exportObj['Material Code'] = materialVal || '';
          break;
        }
      }
    });

    // Style codes: admin + final only (design/production forms do not manage them)
    if (!isProduction && !isDesign) {
      const list = sortByStyleSortNo((product.styleCodes || []).map((item: any, index: number) => {
        const id = item != null ? getStyleCodeId(item, lookup) : '';
        const style = lookup.find((sc) => sc.id === id);
        return {
          id,
          styleCode: style?.styleCode || (typeof item === 'object' ? item?.styleCode : '') || id || '',
          sortNo: storedItemStyleSort(product.styleCodeSorts, id) ?? index + 1,
        };
      }));
      const count = Math.max(list.length, 3);
      for (let index = 0; index < count; index++) {
        const num = index + 1;
        const item = list[index];
        exportObj[`Style Code ${num}`] = item?.styleCode || '';
        exportObj[`Sort No ${num}`] = item ? (item.sortNo ?? num) : '';
      }
    }

    return exportObj;
  };

  const handleExport = async () => {
    try {
      setExportProgress(0);
      setIsLoading(true);
      
      // Check if products are selected
      let productsToExport: Product[] = [];
      
      if (selectedProducts.length > 0) {
        // Export only selected products
        productsToExport = products.filter(product => selectedProducts.includes(product.id));
        
        if (productsToExport.length === 0) {
          toast.error('No selected products found to export');
          setExportProgress(null);
          setIsLoading(false);
          return;
        }
      } else {
        // Export all products
        const response = await axios.get(`${API_ENDPOINTS.products}?limit=100000`);
        const data = response.data as ProductsResponse;
        productsToExport = data.results;
      }
      
      setExportProgress(25);
      
      // Continue animation while fetching categories
      const progressTimer2 = animateProgress(25, 45, 400);
      
      // Fetch all categories and product-attributes in parallel for mapping
      const [categoriesResponse, attributesResponse] = await Promise.all([
        axios.get(`${API_BASE_URL}/categories?page=1&limit=10000`),
        axios.get(`${API_BASE_URL}/product-attributes?page=1&limit=10000`)
      ]);
      const allCategories = categoriesResponse.data.results || [];
      const allAttributes = attributesResponse.data.results || [];
      clearInterval(progressTimer2);
      setExportProgress(50);

      // Create reverse mapping from category ID to category name
      const categoryNameMapping: Record<string, string> = {};
      allCategories.forEach((category: any) => {
        categoryNameMapping[category.id] = category.name;
      });
      // Attribute value ID -> display name (for Needles and other attributes in export)
      const attributeValueIdToName: Record<string, string> = {};
      allAttributes.forEach((attr: any) => {
        (attr.optionValues || []).forEach((value: any) => {
          const valueId = value.id || value._id || value.valueId;
          if (valueId && (value.name != null || value.value != null)) {
            attributeValueIdToName[String(valueId)] = value.name ?? value.value ?? '';
          }
        });
      });
      setExportProgress(60);

      const wb = XLSX.utils.book_new();
      const masters = await getExcelMasters();
      const includeBom = !isDesign && !isFinal;
      const exportOptions = { styleCodeLookup, attributeValueIdToName };

      // Create Products sheet with only user-appropriate fields
      const exportData = productsToExport.map((product, index) => {
        if (index % 100 === 0) {
          setExportProgress(60 + Math.floor((index / productsToExport.length) * 10));
        }
        return buildExportData(product, categoryNameMapping, masters, exportOptions);
      });
      setExportProgress(70);
      
      const ws = XLSX.utils.json_to_sheet(exportData);
      XLSX.utils.book_append_sheet(wb, ws, 'Products');
      appendItemDetailSheets(wb, productsToExport, masters, includeBom);
      setExportProgress(85);
      
      const data2 = excelBlobWithDropdowns(wb, itemWorkbookDropdowns(masters, includeBom));
      
      setExportProgress(95);
      const fileName = selectedProducts.length > 0 
        ? `selected_products_${new Date().toISOString().split('T')[0]}.xlsx`
        : `products_${new Date().toISOString().split('T')[0]}.xlsx`;
      saveAs(data2, fileName);
      setExportProgress(100);
      
      setTimeout(() => {
        setExportProgress(null);
        const message = selectedProducts.length > 0
          ? `${selectedProducts.length} selected product(s) exported successfully`
          : 'Products exported successfully';
        toast.success(message);
      }, 500);
    } catch (error) {
      console.error('Error exporting products:', error);
      setExportProgress(null);
      toast.error('Error exporting products. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  /** Export ALL products (paginated fetch) in same format as Export - for large catalogs e.g. 6000+ */
  const handleExportAll = async () => {
    try {
      setExportProgress(0);
      setIsLoading(true);
      const PAGE_SIZE = 1000;
      let allProducts: Product[] = [];
      let page = 1;
      let totalPages = 1;

      // Paginate through all products
      do {
        const response = await axios.get(
          `${API_ENDPOINTS.products}?page=${page}&limit=${PAGE_SIZE}`
        );
        const data = response.data as ProductsResponse;
        allProducts = [...allProducts, ...(data.results || [])];
        totalPages = data.totalPages ?? 1;
        setExportProgress(Math.min(15, Math.round((page / totalPages) * 15)));
        page++;
      } while (page <= totalPages);

      if (allProducts.length === 0) {
        toast.error('No products found to export');
        setExportProgress(null);
        setIsLoading(false);
        return;
      }

      setExportProgress(20);
      const progressTimer2 = animateProgress(20, 40, 400);
      const [categoriesResponse, attributesResponse] = await Promise.all([
        axios.get(`${API_BASE_URL}/categories?page=1&limit=10000`),
        axios.get(`${API_BASE_URL}/product-attributes?page=1&limit=10000`)
      ]);
      const allCategories = categoriesResponse.data.results || [];
      const allAttributes = attributesResponse.data.results || [];
      clearInterval(progressTimer2);
      setExportProgress(50);

      const categoryNameMapping: Record<string, string> = {};
      allCategories.forEach((category: any) => {
        categoryNameMapping[category.id] = category.name;
      });
      const attributeValueIdToName: Record<string, string> = {};
      allAttributes.forEach((attr: any) => {
        (attr.optionValues || []).forEach((value: any) => {
          const valueId = value.id || value._id || value.valueId;
          if (valueId && (value.name != null || value.value != null)) {
            attributeValueIdToName[String(valueId)] = value.name ?? value.value ?? '';
          }
        });
      });
      setExportProgress(60);

      const wb = XLSX.utils.book_new();
      const masters = await getExcelMasters();
      const includeBom = !isDesign && !isFinal;
      const exportOptions = { styleCodeLookup, attributeValueIdToName };
      const exportData = allProducts.map((product, index) => {
        if (index % 200 === 0) {
          setExportProgress(60 + Math.floor((index / allProducts.length) * 25));
        }
        return buildExportData(product, categoryNameMapping, masters, exportOptions);
      });
      setExportProgress(85);

      const ws = XLSX.utils.json_to_sheet(exportData);
      XLSX.utils.book_append_sheet(wb, ws, 'Products');
      appendItemDetailSheets(wb, allProducts, masters, includeBom);
      const data2 = excelBlobWithDropdowns(wb, itemWorkbookDropdowns(masters, includeBom));
      setExportProgress(95);
      saveAs(data2, `products_all_${new Date().toISOString().split('T')[0]}.xlsx`);
      setExportProgress(100);
      setTimeout(() => {
        setExportProgress(null);
        toast.success(`All ${allProducts.length} products exported successfully`);
      }, 500);
    } catch (error) {
      console.error('Error exporting all products:', error);
      setExportProgress(null);
      toast.error('Error exporting all products. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };
  const handleExportByAttributes = async () => {
    try {
      setExportProgress(0);
      setIsLoading(true);
      
      // If no products are selected, show error
      if (selectedProducts.length === 0) {
        toast.error('Please select at least one product to export');
        setExportProgress(null);
        setIsLoading(false);
        return;
      }

      // Start smooth progress animation
      const progressTimer = animateProgress(0, 15, 200);
      
      // Get only selected products
      const selectedProductsData = products.filter(product => selectedProducts.includes(product.id));
      clearInterval(progressTimer);
      setExportProgress(20);
      
      // Continue animation while fetching attributes
      const progressTimer2 = animateProgress(20, 40, 300);
      
      // Fetch all attributes to create reverse mapping
      const attributesResponse = await axios.get(`${API_BASE_URL}/product-attributes?page=1&limit=10000`);
      const allAttributes = attributesResponse.data.results || [];
      clearInterval(progressTimer2);
      setExportProgress(45);
      
      // Create reverse mapping: attribute value ID -> { attribute name, attribute value name }
      const reverseMapping: Record<string, { attributeName: string, attributeValueName: string }> = {};
      allAttributes.forEach((attr: any) => {
        attr.optionValues.forEach((value: any) => {
          const valueId = value.id || value._id || value.valueId;
          if (valueId) {
            reverseMapping[valueId.toString()] = {
              attributeName: attr.name,
              attributeValueName: value.name
            };
          }
        });
      });
      setExportProgress(55);
      
      const wb = XLSX.utils.book_new();

      // Create Attributes sheet for selected products only - filter by user type
      const attributesData = selectedProductsData.flatMap((product, index) => {
        if (index % 10 === 0) {
          // Update progress during data processing
          setExportProgress(55 + Math.floor((index / selectedProductsData.length) * 20));
        }
        if (product.attributes && Object.keys(product.attributes).length > 0) {
          return Object.entries(product.attributes)
            .filter(([attrName]) => {
              // Always exclude MRP from attributes (it's now in style codes)
              if (attrName.toLowerCase() === 'mrp' || attrName.toLowerCase() === 'material code') {
                return false;
              }
              // Filter attributes based on user type
              if (isProduction) {
                return isSharedItemAttribute(attrName);
              } else if (isFinal) {
                return shouldShowAttributeForFinal(attrName, isFinal);
              } else if (isDesign) {
                return shouldShowAttribute(attrName, isDesign);
              }
              return true; // Other users see all attributes
            })
            .map(([attrName, attrValueId]) => {
              const mapping = reverseMapping[attrValueId];
              return {
                'Material Code': product.materialCode || '',
                'Product ID': product.id,
                'Product Name': product.name,
                'Attribute Name': attrName,
                'Attribute Value': mapping ? mapping.attributeValueName : attrValueId
              };
            });
        }
        return [];
      });
      setExportProgress(80);
      
      if (attributesData.length > 0) {
        const ws = XLSX.utils.json_to_sheet(attributesData);
        XLSX.utils.book_append_sheet(wb, ws, 'Attributes');
      } else {
        // If no attributes found, create a sheet with just product info
        const productData = selectedProductsData.map(product => ({
          'Product ID': product.id,
          'Product Name': product.name,
          'Note': 'No attributes found for this product'
        }));
        const ws = XLSX.utils.json_to_sheet(productData);
        XLSX.utils.book_append_sheet(wb, ws, 'Attributes');
      }
      setExportProgress(90);

      const masters = await getExcelMasters();
      const data2 = excelBlobWithDropdowns(wb, { Attributes: attributeSheetDropdowns(masters) });
      
      setExportProgress(95);
      saveAs(data2, `selected_products_attributes_${new Date().toISOString().split('T')[0]}.xlsx`);
      setExportProgress(100);
      
      setTimeout(() => {
        setExportProgress(null);
        toast.success(`Attributes exported for ${selectedProducts.length} selected product(s)`);
      }, 500);
    } catch (error) {
      console.error('Error exporting attributes:', error);
      setExportProgress(null);
      toast.error('Error exporting attributes. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleExportByBOM = async () => {
    try {
      setExportProgress(0);
      setIsLoading(true);
      
      // If no products are selected, show error
      if (selectedProducts.length === 0) {
        toast.error('Please select at least one product to export');
        setExportProgress(null);
        setIsLoading(false);
        return;
      }

      // Start smooth progress animation
      const progressTimer = animateProgress(0, 10, 200);
      
      // Get only selected products
      const selectedProductsData = products.filter(product => selectedProducts.includes(product.id));
      clearInterval(progressTimer);
      setExportProgress(15);
      
      // Continue animation while fetching fabric catalogs
      const progressTimer2 = animateProgress(15, 25, 300);
      
      // Fetch all fabric catalogs to create reverse mapping
      let allFabricCatalogs: FabricCatalog[] = [];
      let currentPage = 1;
      let hasMore = true;
      const totalPagesEstimate = 10; // Estimate for progress calculation
      
      while (hasMore) {
        const response = await fabricCatalogService.getFabricCatalogs({
          page: currentPage,
          limit: 1000,
          status: 'active'
        });
        
        allFabricCatalogs = [...allFabricCatalogs, ...(response.results || [])];
        
        // Update progress during pagination
        const progressPercent = 25 + Math.min((currentPage / totalPagesEstimate) * 30, 30);
        setExportProgress(Math.round(progressPercent));
        
        if (currentPage >= response.totalPages) {
          hasMore = false;
        } else {
          currentPage++;
        }
      }
      clearInterval(progressTimer2);
      setExportProgress(55);
      
      const fabricSortById: Record<string, string> = {};
      allFabricCatalogs.forEach((fabric: FabricCatalog) => {
        if (fabric.fabricSortNo) fabricSortById[fabric.id] = fabric.fabricSortNo;
      });
      setExportProgress(60);
      
      const wb = XLSX.utils.book_new();

      // Create BOM sheet for selected products only
      const bomData = selectedProductsData.flatMap((product, index) => {
        if (index % 5 === 0) {
          // Update progress during data processing
          setExportProgress(60 + Math.floor((index / selectedProductsData.length) * 15));
        }
        const lines = product.bom || [];
        if (lines.length === 0) {
          return [{
            'Material Code': product.materialCode || '',
            'Product ID': product.id,
            'Product Name': product.name,
            'Sort No': '',
            'Size': '',
            'UOM': '',
            'Pcs per meter': '',
            'Unit Cost': '',
          }];
        }
        return lines.map((bom) => {
          const fabricRef = bom.fabricCatalogId;
          const fabricId = bomFabricId(fabricRef) || String(bom.yarnCatalogId || '');
          const sortFromRef = fabricRef && typeof fabricRef === 'object' ? fabricRef.fabricSortNo || '' : '';
          const pcs = bom.piecesPerMeter && bom.piecesPerMeter > 0
            ? bom.piecesPerMeter
            : bom.quantity > 0
              ? Number((1 / bom.quantity).toFixed(6))
              : '';
          return {
            'Material Code': product.materialCode || '',
            'Product ID': product.id,
            'Product Name': product.name,
            'Sort No': sortFromRef || fabricSortById[fabricId] || '',
            'Size': bom.sizeLabel || '',
            'UOM': bom.uom || 'CM',
            'Pcs per meter': pcs,
            'Unit Cost': bom.unitCost ?? '',
          };
        });
      });

      const masters = await getExcelMasters();
      // Packaging sheet if rawMaterials present
      const packagingData = selectedProductsData.flatMap((product) =>
        (product.rawMaterials || []).map((rm: any) => {
          const rawId = typeof rm.rawMaterialId === 'object' ? ((rm.rawMaterialId as any)?.id || (rm.rawMaterialId as any)?._id || '') : (rm.rawMaterialId || '');
          return {
            'Material Code': product.materialCode || '',
            'Product ID': product.id,
            'Product Name': product.name,
            'Packaging Material': masters.rawMaterials.find((item) => item.id === String(rawId))?.name || String(rawId),
            'Role': rm.materialRole || 'packing',
            'Quantity': rm.quantity,
            'Unit Cost': rm.unitCost ?? '',
          };
        })
      );
      setExportProgress(80);
      
      if (bomData.length > 0) {
        const ws = XLSX.utils.json_to_sheet(bomData);
        XLSX.utils.book_append_sheet(wb, ws, 'BOM');
      } else {
        // If no BOM found, create a sheet with just product info
        const productData = selectedProductsData.map(product => ({
          'Product ID': product.id,
          'Product Name': product.name,
          'Note': 'No BOM found for this product'
        }));
        const ws = XLSX.utils.json_to_sheet(productData);
        XLSX.utils.book_append_sheet(wb, ws, 'BOM');
      }
      if (packagingData.length > 0) {
        const wsPkg = XLSX.utils.json_to_sheet(packagingData);
        XLSX.utils.book_append_sheet(wb, wsPkg, 'Packaging');
      }
      setExportProgress(90);

      const data2 = excelBlobWithDropdowns(wb, {
        BOM: bomSheetDropdowns(masters),
        Packaging: packagingSheetDropdowns(masters),
      });
      
      setExportProgress(95);
      saveAs(data2, `selected_products_bom_${new Date().toISOString().split('T')[0]}.xlsx`);
      setExportProgress(100);
      
      setTimeout(() => {
        setExportProgress(null);
        toast.success(`BOM exported for ${selectedProducts.length} selected product(s)`);
      }, 500);
    } catch (error) {
      console.error('Error exporting BOM:', error);
      setExportProgress(null);
      toast.error('Error exporting BOM. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleExportByProcesses = async () => {
    try {
      setExportProgress(0);
      setIsLoading(true);
      
      // If no products are selected, show error
      if (selectedProducts.length === 0) {
        toast.error('Please select at least one product to export');
        setExportProgress(null);
        setIsLoading(false);
        return;
      }

      // Start smooth progress animation
      const progressTimer = animateProgress(0, 15, 200);
      
      // Get only selected products
      const selectedProductsData = products.filter(product => selectedProducts.includes(product.id));
      clearInterval(progressTimer);
      setExportProgress(20);
      
      // Continue animation while fetching processes
      const progressTimer2 = animateProgress(20, 35, 300);
      
      // Fetch all processes to create reverse mapping
      const processesResponse = await axios.get(`${API_BASE_URL}/processes?page=1&limit=10000`);
      const processes = processesResponse.data.results;
      clearInterval(progressTimer2);
      setExportProgress(45);
      
      // Create reverse mapping from process ID to process name
      const processNameMapping: Record<string, string> = {};
      processes.forEach((process: any) => {
        processNameMapping[process.id] = process.name;
      });
      setExportProgress(55);
      
      const wb = XLSX.utils.book_new();

      // Create Processes sheet for selected products only
      const processesData = selectedProductsData.flatMap((product, index) => {
        if (index % 5 === 0) {
          // Update progress during data processing
          setExportProgress(55 + Math.floor((index / selectedProductsData.length) * 20));
        }
        return (product.processes || []).map(process => ({
          'Material Code': product.materialCode || '',
          'Product ID': product.id,
          'Product Name': product.name,
          'Process Name': processNameMapping[process.processId || process.process || ''] || (process.processId || process.process || '')
        }));
      });
      setExportProgress(80);
      
      if (processesData.length > 0) {
        const ws = XLSX.utils.json_to_sheet(processesData);
        XLSX.utils.book_append_sheet(wb, ws, 'Processes');
      } else {
        // If no processes found, create a sheet with just product info
        const productData = selectedProductsData.map(product => ({
          'Product ID': product.id,
          'Product Name': product.name,
          'Note': 'No processes found for this product'
        }));
        const ws = XLSX.utils.json_to_sheet(productData);
        XLSX.utils.book_append_sheet(wb, ws, 'Processes');
      }
      setExportProgress(90);

      const masters = await getExcelMasters();
      const data2 = excelBlobWithDropdowns(wb, { Processes: processSheetDropdowns(masters) });
      
      setExportProgress(95);
      saveAs(data2, `selected_products_processes_${new Date().toISOString().split('T')[0]}.xlsx`);
      setExportProgress(100);
      
      setTimeout(() => {
        setExportProgress(null);
        toast.success(`Processes exported for ${selectedProducts.length} selected product(s)`);
      }, 500);
    } catch (error) {
      console.error('Error exporting processes:', error);
      setExportProgress(null);
      toast.error('Error exporting processes. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleExportByStyleCodes = async () => {
    try {
      setExportProgress(0);
      setIsLoading(true);
      
      // If no products are selected, show error
      if (selectedProducts.length === 0) {
        toast.error('Please select at least one product to export');
        setExportProgress(null);
        setIsLoading(false);
        return;
      }

      // Start smooth progress animation
      const progressTimer = animateProgress(0, 15, 200);
      
      // Get only selected products
      const selectedProductsData = products.filter(product => selectedProducts.includes(product.id));
      clearInterval(progressTimer);
      setExportProgress(20);
      
      const wb = XLSX.utils.book_new();
      const masters = await getExcelMasters();
      const styleListRes = await styleCodeService.list({ limit: 5000, sortBy: 'sortNo:asc,styleCode:asc' });
      const styleList = ((styleListRes as any)?.results ?? styleListRes ?? []) as any[];
      const styleById = new Map<string, any>();
      (Array.isArray(styleList) ? styleList : []).forEach((style) => {
        const id = String(style.id || style._id || '');
        if (id) styleById.set(id, style);
      });

      // Create Style Codes sheet for selected products only
      const styleCodesData = selectedProductsData.flatMap((product, index) => {
        if (index % 10 === 0) {
          // Update progress during data processing
          setExportProgress(20 + Math.floor((index / selectedProductsData.length) * 60));
        }
        if (product.styleCodes && product.styleCodes.length > 0) {
          return sortByStyleSortNo(product.styleCodes.map((styleCode: any, styleIndex: number) => {
            const id = typeof styleCode === 'object' && styleCode
              ? String(styleCode.id || styleCode._id || '')
              : String(styleCode || '');
            const style = styleById.get(id) || (typeof styleCode === 'object' ? styleCode : null);
            return {
              styleCode: style?.styleCode || masters.styles.find((item) => item.id === id)?.name || '',
              sortNo: storedItemStyleSort(product.styleCodeSorts, id) ?? styleIndex + 1,
              eanCode: style?.eanCode || '',
              mrp: style?.mrp ?? '',
            };
          })).map((style) => ({
            'Material Code': product.materialCode || '',
            'Product ID': product.id,
            'Product Name': product.name,
            'Sort No': style.sortNo,
            'Style Code': style.styleCode,
            'EAN Code': style.eanCode,
            'MRP': style.mrp
          }));
        }
        return [];
      });
      setExportProgress(85);
      
      if (styleCodesData.length > 0) {
        const ws = XLSX.utils.json_to_sheet(styleCodesData);
        XLSX.utils.book_append_sheet(wb, ws, 'Style Codes');
      } else {
        // If no style codes found, create a sheet with just product info
        const productData = selectedProductsData.map(product => ({
          'Product ID': product.id,
          'Product Name': product.name,
          'Note': 'No style codes found for this product'
        }));
        const ws = XLSX.utils.json_to_sheet(productData);
        XLSX.utils.book_append_sheet(wb, ws, 'Style Codes');
      }
      setExportProgress(90);

      const data2 = excelBlobWithDropdowns(wb, { 'Style Codes': styleSheetDropdowns(masters) });
      
      setExportProgress(95);
      saveAs(data2, `selected_products_style_codes_${new Date().toISOString().split('T')[0]}.xlsx`);
      setExportProgress(100);
      
      setTimeout(() => {
        setExportProgress(null);
        toast.success(`Style codes exported for ${selectedProducts.length} selected product(s)`);
      }, 500);
    } catch (error) {
      console.error('Error exporting style codes:', error);
      setExportProgress(null);
      toast.error('Error exporting style codes. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleDownloadTemplate = async () => {
    try {
      const wb = XLSX.utils.book_new();
      const masters = await getExcelMasters();
      const allowedFields = getAllowedFields(masters);
      const includeBom = !isDesign && !isFinal;

      /**
       * Builds one example template row using current role columns.
       * @param exampleNum - 1-based example index for sample values
       */
      const buildTemplateRow = (exampleNum: number) => {
        const row: Record<string, any> = {};
        const category = masters.categories[exampleNum - 1]?.name || masters.categories[0]?.name || '';
        const fabric = masters.fabrics[exampleNum - 1]?.name || '';
        if (allowedFields.includes('ID')) row['ID'] = '';
        if (allowedFields.includes('Material Code')) row['Material Code'] = exampleNum === 1 ? 'MAT-001' : 'MAT-002';
        if (allowedFields.includes('Name')) row['Name'] = `Example Product ${exampleNum}`;
        if (allowedFields.includes('Category')) row['Category'] = category;
        if (allowedFields.includes('Software Code')) row['Software Code'] = '';
        if (allowedFields.includes('Vendor Code')) row['Vendor Code'] = exampleNum === 1 ? '456' : '';
        if (allowedFields.includes('Pieces per Cut')) row['Pieces per Cut'] = exampleNum === 1 ? 3 : 4;
        if (allowedFields.includes('HSN Code')) row['HSN Code'] = exampleNum === 1 ? '6109' : '';
        if (allowedFields.includes('GST')) row['GST'] = exampleNum === 1 ? '5' : '12';
        if (allowedFields.includes('Production Type')) row['Production Type'] = exampleNum === 1 ? 'normal' : 'embroidery';
        if (allowedFields.includes('Factory Code')) row['Factory Code'] = '';
        if (allowedFields.includes('Description')) row['Description'] = exampleNum === 1 ? 'Example product description' : 'Another example product';
        if (allowedFields.includes('Fabric Sort No')) row['Fabric Sort No'] = fabric;
        if (allowedFields.includes('Size')) row['Size'] = exampleNum === 1 ? '47*47' : '45*45';
        if (allowedFields.includes('UOM')) row['UOM'] = 'CM';
        if (allowedFields.includes('Pcs per meter')) row['Pcs per meter'] = exampleNum === 1 ? 5.9 : 6.2;
        masters.attributes.forEach((attr) => {
          if (allowedFields.includes(attr.name)) row[attr.name] = attr.values[exampleNum - 1] || attr.values[0] || '';
        });
        if (!isProduction && !isDesign) {
          row['Style Code 1'] = masters.styles[exampleNum - 1]?.name || '';
          row['Sort No 1'] = masters.styles[exampleNum - 1]?.sortNo ?? 1;
          row['Style Code 2'] = '';
          row['Sort No 2'] = '';
          row['Style Code 3'] = '';
          row['Sort No 3'] = '';
        }
        return row;
      };

      const templateData = [buildTemplateRow(1), buildTemplateRow(2)];
      
      const ws = XLSX.utils.json_to_sheet(templateData);
      XLSX.utils.book_append_sheet(wb, ws, 'Products');
      if (includeBom) {
        appendItemDetailSheets(wb, templateData.map((row, index) => ({
          id: String(index),
          materialCode: row['Material Code'],
          bom: row['Fabric Sort No'] ? [{
            fabricCatalogId: { fabricSortNo: row['Fabric Sort No'] },
            sizeLabel: row['Size'],
            uom: row['UOM'],
            piecesPerMeter: Number(row['Pcs per meter']) || 0,
          }] : [],
          rawMaterials: [],
          processes: [],
        })), masters, true);
      }

      const instructionsTemplate = [
        { 'Instructions': 'How to use this template:', '': '' },
        { 'Instructions': '1. The Products sheet columns match the item form fields for your user role. Replace the example rows before importing.', '': '' },
        { 'Instructions': `2. Required fields: ${getRequiredFields()}`, '': '' },
        { 'Instructions': '3. Optional: Name, Factory Code, Vendor Code, Pieces per Cut, HSN Code, GST, Description, Style Codes.', '': '' },
        { 'Instructions': '4. Category, Production Type, Pieces per Cut, Fabric Sort No, Size, UOM, attributes, and Style Codes have dropdowns. Pick a value from the dropdown.', '': '' },
        { 'Instructions': '5. ID: leave empty to create a new item. Include ID, or an existing Material Code, to update that item.', '': '' },
        { 'Instructions': '6. Software Code: leave empty on create (auto-generated); keep for reference on updates.', '': '' },
        { 'Instructions': '7. Material Code is required and must be unique.', '': '' },
        { 'Instructions': '8. Fabric Sort No is the fabric master sort number used to build the item. Extra fabrics can be listed on the BOM sheet.', '': '' },
        { 'Instructions': '9. BOM, Packaging, and Processes sheets are linked by Material Code.', '': '' },
      ];
      const wsInstructions = XLSX.utils.json_to_sheet(instructionsTemplate);
      XLSX.utils.book_append_sheet(wb, wsInstructions, 'Instructions');

      const data = excelBlobWithDropdowns(wb, itemWorkbookDropdowns(masters, includeBom));
      
      saveAs(data, 'product_template.xlsx');
      toast.success('Template downloaded successfully');
    } catch (error) {
      console.error('Error generating template:', error);
      toast.error('Error generating template. Please try again.');
    }
  };

  const handleDownloadAttributesTemplate = async () => {
    try {
      const wb = XLSX.utils.book_new();
      const masters = await getExcelMasters();

      // Create Attributes template
      const attributesTemplateData = (masters.attributes.length ? masters.attributes.slice(0, 3) : [{ id: '', name: '', values: [] }]).map((attr, index) => ({
        'Material Code': masters.materialCodes[index] || masters.materialCodes[0] || '',
        'Product ID': '',
        'Product Name': '',
        'Attribute Name': attr.name,
        'Attribute Value': attr.values[0] || '',
      }));
      
      const ws = XLSX.utils.json_to_sheet(attributesTemplateData);
      XLSX.utils.book_append_sheet(wb, ws, 'Attributes');

      // Add instructions sheet
      const instructionsTemplate = [
        {
          'Instructions': 'How to use Attributes Import Template:',
          '': ''
        },
        {
          'Instructions': '1. This template is for updating product attributes only (not creating products).',
          '': ''
        },
        {
          'Instructions': '2. Select Material Code from the dropdown. Product ID is optional.',
          '': ''
        },
        {
          'Instructions': '3. Product Name is for reference only (not used in import).',
          '': ''
        },
        {
          'Instructions': '4. Attribute Name must match an existing attribute category name exactly.',
          '': ''
        },
        {
          'Instructions': '5. Attribute Value must be a valid option value for that attribute exactly.',
          '': ''
        },
        {
          'Instructions': '6. Each row represents one attribute-value pair for a product.',
          '': ''
        },
        {
          'Instructions': '7. Multiple attributes for the same product should be on separate rows.',
          '': ''
        },
        {
          'Instructions': '8. The system will automatically map attribute names and values to their IDs.',
          '': ''
        },
        {
          'Instructions': '9. Make sure attribute names and values exist in your Attributes section.',
          '': ''
        }
      ];
      const wsInstructions = XLSX.utils.json_to_sheet(instructionsTemplate);
      XLSX.utils.book_append_sheet(wb, wsInstructions, 'Instructions');

      const data = excelBlobWithDropdowns(wb, { Attributes: attributeSheetDropdowns(masters) });
      
      saveAs(data, 'attributes_import_template.xlsx');
      toast.success('Attributes template downloaded successfully');
    } catch (error) {
      console.error('Error generating attributes template:', error);
      toast.error('Error generating attributes template. Please try again.');
    }
  };

  const handleDownloadBOMTemplate = async () => {
    try {
      const wb = XLSX.utils.book_new();
      const masters = await getExcelMasters();

      // Create BOM template
      const bomTemplateData = [
        {
          'Material Code': masters.materialCodes[0] || '',
          'Product ID': '',
          'Product Name': '',
          'Sort No': masters.fabrics[0]?.name || '',
          'Size': '47*47',
          'UOM': 'CM',
          'Pcs per meter': '',
          'Unit Cost': ''
        },
        {
          'Material Code': masters.materialCodes[1] || masters.materialCodes[0] || '',
          'Product ID': '',
          'Product Name': '',
          'Sort No': masters.fabrics[1]?.name || masters.fabrics[0]?.name || '',
          'Size': '45*45',
          'UOM': 'CM',
          'Pcs per meter': '',
          'Unit Cost': ''
        }
      ];
      
      const ws = XLSX.utils.json_to_sheet(bomTemplateData);
      XLSX.utils.book_append_sheet(wb, ws, 'BOM');

      // Add instructions sheet
      const instructionsTemplate = [
        {
          'Instructions': 'How to use BOM Import Template:',
          '': ''
        },
        {
          'Instructions': '1. This template is for updating product fabric BOM only (not creating products).',
          '': ''
        },
        {
          'Instructions': '2. Select Material Code from the dropdown. Product ID is optional.',
          '': ''
        },
        {
          'Instructions': '3. Product Name is for reference only and is not imported.',
          '': ''
        },
        {
          'Instructions': '4. Sort No is the fabric master code (for example H0001W). It must match a fabric catalog sort number.',
          '': ''
        },
        {
          'Instructions': '5. Fill Size, UOM, and Pcs per meter. UOM defaults to CM when blank. Metres per piece is calculated as 1 / Pcs per meter.',
          '': ''
        },
        {
          'Instructions': '6. Unit Cost is optional. Leave it blank to use the fabric catalog rate.',
          '': ''
        },
        {
          'Instructions': '7. One row per fabric. Repeat Product ID for each extra fabric on the same product.',
          '': ''
        }
      ];
      const wsInstructions = XLSX.utils.json_to_sheet(instructionsTemplate);
      XLSX.utils.book_append_sheet(wb, wsInstructions, 'Instructions');

      const data = excelBlobWithDropdowns(wb, { BOM: bomSheetDropdowns(masters) });
      
      saveAs(data, 'bom_import_template.xlsx');
      toast.success('BOM template downloaded successfully');
    } catch (error) {
      console.error('Error generating BOM template:', error);
      toast.error('Error generating BOM template. Please try again.');
    }
  };

  const handleDownloadProcessesTemplate = async () => {
    try {
      const wb = XLSX.utils.book_new();
      const masters = await getExcelMasters();

      // Create Processes template
      const processesTemplateData = (masters.processes.length ? masters.processes.slice(0, 3) : [{ id: '', name: '' }]).map((process, index) => ({
        'Material Code': masters.materialCodes[index] || masters.materialCodes[0] || '',
        'Product ID': '',
        'Product Name': '',
        'Process Name': process.name,
      }));
      
      const ws = XLSX.utils.json_to_sheet(processesTemplateData);
      XLSX.utils.book_append_sheet(wb, ws, 'Processes');

      // Add instructions sheet
      const instructionsTemplate = [
        {
          'Instructions': 'How to use Processes Import Template:',
          '': ''
        },
        {
          'Instructions': '1. This template is for updating product processes only (not creating products).',
          '': ''
        },
        {
          'Instructions': '2. Select Material Code from the dropdown. Product ID is optional.',
          '': ''
        },
        {
          'Instructions': '3. Product Name is for reference only (not used in import).',
          '': ''
        },
        {
          'Instructions': '4. Process Name must be the exact name of a process from your system (not ID).',
          '': ''
        },
        {
          'Instructions': '5. Each row represents one process for a product.',
          '': ''
        },
        {
          'Instructions': '6. Multiple processes for the same product should be on separate rows.',
          '': ''
        }
      ];
      const wsInstructions = XLSX.utils.json_to_sheet(instructionsTemplate);
      XLSX.utils.book_append_sheet(wb, wsInstructions, 'Instructions');

      const data = excelBlobWithDropdowns(wb, { Processes: processSheetDropdowns(masters) });
      
      saveAs(data, 'processes_import_template.xlsx');
      toast.success('Processes template downloaded successfully');
    } catch (error) {
      console.error('Error generating processes template:', error);
      toast.error('Error generating processes template. Please try again.');
    }
  };

  const handleDownloadStyleCodesTemplate = async () => {
    try {
      const wb = XLSX.utils.book_new();
      const masters = await getExcelMasters();

      // Create Style Codes template
      const styleCodesTemplateData = (masters.styles.length ? masters.styles.slice(0, 3) : [{ id: '', name: '' }]).map((style, index) => ({
        'Material Code': masters.materialCodes[index] || masters.materialCodes[0] || '',
        'Product ID': '',
        'Product Name': '',
        'Sort No': style.sortNo ?? 1,
        'Style Code': style.name,
        'EAN Code': '',
        'MRP': '',
      }));
      
      const ws = XLSX.utils.json_to_sheet(styleCodesTemplateData);
      XLSX.utils.book_append_sheet(wb, ws, 'Style Codes');

      // Add instructions sheet
      const instructionsTemplate = [
        {
          'Instructions': 'How to use Style Codes Import Template:',
          '': ''
        },
        {
          'Instructions': '1. This template is for updating product style codes only (not creating products).',
          '': ''
        },
        {
          'Instructions': '2. Select Material Code from the dropdown. Product ID is optional.',
          '': ''
        },
        {
          'Instructions': '3. Product Name is for reference only (not used in import).',
          '': ''
        },
        {
          'Instructions': '4. Select Style Code from the dropdown. EAN Code and MRP are for reference only.',
          '': ''
        },
        {
          'Instructions': '5. MRP is optional. If given, it must be 0 or more.',
          '': ''
        },
        {
          'Instructions': '6. Each row represents one style code entry for a product.',
          '': ''
        },
        {
          'Instructions': '7. Multiple style codes for the same product should be on separate rows.',
          '': ''
        },
        {
          'Instructions': '8. All style codes in the file will replace existing style codes for each product.',
          '': ''
        }
      ];
      const wsInstructions = XLSX.utils.json_to_sheet(instructionsTemplate);
      XLSX.utils.book_append_sheet(wb, wsInstructions, 'Instructions');

      const data = excelBlobWithDropdowns(wb, { 'Style Codes': styleSheetDropdowns(masters) });
      
      saveAs(data, 'style_codes_import_template.xlsx');
      toast.success('Style Codes template downloaded successfully');
    } catch (error) {
      console.error('Error generating style codes template:', error);
      toast.error('Error generating style codes template. Please try again.');
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportProgress(0);
    const loadingToast = toast.loading('Importing products...');
    try {
      const reader = new FileReader();
      reader.onload = async (e) => {
        try {
          const data = new Uint8Array(e.target?.result as ArrayBuffer);
          const workbook = XLSX.read(data, { type: 'array' });

          // Parse Products Sheet
          const productsSheet = workbook.Sheets['Products'];
          if (!productsSheet) {
            throw new Error('Products sheet not found in the Excel file');
          }
          const excelMasters = await getExcelMasters();
          const bomSheetRows = readExcelSheet(workbook, 'BOM');
          const packagingSheetRows = readExcelSheet(workbook, 'Packaging');
          const processSheetRows = readExcelSheet(workbook, 'Processes');
          const rawProductsData = XLSX.utils.sheet_to_json<any>(productsSheet, { defval: '' });
          // Normalize rows: trim header keys so "Name ", " Style Code ID 1 " etc. match expected keys
          const productsData = rawProductsData.map((row: any) => {
            const normalized: Record<string, any> = {};
            Object.keys(row).forEach(k => {
              const key = (k && typeof k === 'string') ? k.trim() : k;
              if (key) normalized[key] = row[k];
            });
            return normalized;
          }).filter((row: any) => Object.values(row).some((value) => String(value ?? '').trim() !== ''));
          console.log('Parsed products data:', productsData);

          const getRowVal = (row: any, key: string) => {
            const val = row[key];
            if (val !== undefined && val !== null) return val;
            const keyLower = key.toLowerCase();
            const foundKey = Object.keys(row).find(k => k.trim().toLowerCase() === keyLower);
            return foundKey != null ? row[foundKey] : undefined;
          };

          // Use all rows from the sheet; no front-end validation for Name or style codes (backend may validate).
          const validProducts = productsData;
          if (validProducts.length === 0) {
            toast.error('No rows found in the Excel file.');
            setImportProgress(null);
            toast.dismiss(loadingToast);
            return;
          }

          setImportProgress(25);

          // Fetch categories, style codes, and product-attributes for mapping
          const [categoriesResponse, styleCodesListRes, attributesResponse] = await Promise.all([
            axios.get(`${API_BASE_URL}/categories?page=1&limit=10000`),
            styleCodeService.list({ limit: 5000, sortBy: 'sortNo:asc,styleCode:asc' }),
            axios.get(`${API_BASE_URL}/product-attributes?page=1&limit=10000`)
          ]);
          const allCategories = categoriesResponse.data.results || [];
          const styleCodesList = (styleCodesListRes as any)?.results ?? (styleCodesListRes as any) ?? [];
          const styleCodeLookupList = Array.isArray(styleCodesList) ? styleCodesList.map((sc: any) => ({
            id: sc.id ?? sc._id ?? '',
            styleCode: (sc.styleCode ?? '').toString().trim().toLowerCase(),
            eanCode: sc.eanCode ?? '',
            mrp: sc.mrp ?? 0
          })) : [];
          const allAttributes = attributesResponse?.data?.results || [];

          const categoryMapping: Record<string, string> = {};
          allCategories.forEach((category: any) => {
            categoryMapping[category.name.toLowerCase()] = category.id;
          });
          const styleCodeToIdMap: Record<string, string> = {};
          styleCodeLookupList.forEach((sc: { id: string; styleCode: string }) => {
            if (sc.styleCode && sc.id) styleCodeToIdMap[sc.styleCode] = sc.id;
          });
          // Needles: resolve Excel value (id or name) -> option value name (backend expects string from masters e.g. Needles: "7 GG")
          const needlesToNameMap: Record<string, string> = {};
          /**
           * Maps an attribute's option ids and names onto a lookup used during Excel import.
           * @param attr - Product attribute from the attributes master
           * @param target - Lookup filled with id and name keys
           */
          const mapOptionNames = (attr: any, target: Record<string, string>) => {
            if (!attr || !Array.isArray(attr.optionValues)) return;
            attr.optionValues.forEach((opt: any) => {
              const id = String(opt.id || opt._id || opt.valueId || '');
              const name = (opt.name || opt.value || '').toString().trim();
              if (name) {
                target[name.toLowerCase()] = name;
                target[name] = name;
              }
              if (id) target[id] = name || id;
            });
          };
          mapOptionNames(allAttributes.find((a: any) => (a.name || '').toLowerCase() === 'needles'), needlesToNameMap);

          setImportProgress(50);

          // Extract style code IDs: prefer "Style Code ID 1", else resolve "Style Code 1" via master lookup (use getRowVal so export/template column names match)
          const extractStyleCodeIds = (row: any): string[] => {
            const ids: string[] = [];
            const lastIndex = highestStyleCodeIndex(row || {});
            for (let index = 1; index <= lastIndex; index++) {
              const idKey = `Style Code ID ${index}`;
              const idVal = String(getRowVal(row, idKey) ?? '').trim();
              if (idVal) {
                if (!ids.includes(idVal)) ids.push(idVal);
                continue;
              }
              const styleCodeKey = `Style Code ${index}`;
              const styleCodeVal = String(getRowVal(row, styleCodeKey) ?? '').trim();
              if (!styleCodeVal) continue;
              const resolvedId = styleCodeToIdMap[styleCodeVal.toLowerCase()];
              if (resolvedId) {
                if (!ids.includes(resolvedId)) ids.push(resolvedId);
              } else detailErrors.push(`Style Code "${styleCodeVal}" is not in the style code master`);
            }
            return ids;
          };

          /**
           * Extract this item's Sort No N values beside Style Code N.
           * @param row - Spreadsheet row
           */
          const extractStyleCodeSorts = (row: any): Array<{ styleCode: string; sortNo: number }> => {
            const sorts: Array<{ styleCode: string; sortNo: number }> = [];
            const lastIndex = highestStyleCodeIndex(row || {});
            for (let index = 1; index <= lastIndex; index++) {
              const idVal = String(getRowVal(row, `Style Code ID ${index}`) ?? '').trim();
              const styleCodeVal = String(getRowVal(row, `Style Code ${index}`) ?? '').trim();
              const styleId = idVal || (styleCodeVal ? styleCodeToIdMap[styleCodeVal.toLowerCase()] : '');
              if (!styleId || sorts.some((entry) => entry.styleCode === styleId)) continue;
              try {
                const sortNo = parseSortNo(getRowVal(row, `Sort No ${index}`)) ?? index;
                sorts.push({ styleCode: styleId, sortNo });
              } catch (error) {
                detailErrors.push(error instanceof Error ? error.message : 'Invalid Sort No');
              }
            }
            return sorts;
          };

          /**
           * Maps category name from Excel to category id.
           * @param categoryName - Category display name from the sheet
           */
          const resolveCategoryId = (categoryName: string): string => {
            const trimmed = categoryName.trim();
            if (!trimmed) return '';
            const mapped = categoryMapping[trimmed.toLowerCase()];
            if (!mapped) console.warn(`Category "${trimmed}" not found in the system`);
            return mapped || '';
          };

          /**
           * Reads optional string columns shared by design/admin forms.
           * @param row - Normalized Excel row
           * @param productData - Mutable import payload
           */
          const applySharedOptionalFields = (row: any, productData: any) => {
            productData.vendorCode = String(getRowVal(row, 'Vendor Code') ?? '').trim() || '';
            productData.hsnCode = String(getRowVal(row, 'HSN Code') ?? '').trim() || '';
            productData.gst = String(getRowVal(row, 'GST') ?? '').trim() || '';
            const piecesRaw = String(getRowVal(row, 'Pieces per Cut') ?? '').trim();
            if (piecesRaw) {
              const pieces = Number(piecesRaw);
              if (pieces === 3 || pieces === 4) productData.piecesPerCut = pieces;
            }
          };

          const detailErrors: string[] = [];
          const existingByMaterial = new Map<string, string>();
          try {
            const existingRes = await axios.get(`${API_ENDPOINTS.products}?limit=100000`);
            (existingRes.data?.results || []).forEach((existing: Product) => {
              const code = String(existing.materialCode || '').trim().toLowerCase();
              if (code) existingByMaterial.set(code, existing.id);
            });
          } catch (error) {
            console.error('Could not load existing material codes:', error);
            throw new Error('Could not check existing material codes. Please try again.');
          }

          // Transform data for bulk import — columns match Template / Export / form
          const transformedProducts = validProducts.map((row: any) => {
            const idVal = getRowVal(row, 'ID');
            const productId = idVal !== undefined && idVal !== null && String(idVal).trim() !== '' ? String(idVal).trim() : undefined;
            const productData: any = {
              id: productId,
            };

            const styleCodeIds = !isProduction && !isDesign ? extractStyleCodeIds(row) : [];
            const styleCodeSorts = !isProduction && !isDesign ? extractStyleCodeSorts(row) : [];
            const needlesVal = String(getRowVal(row, 'Needles') ?? '').trim();
            if (needlesVal) {
              productData.attributes = productData.attributes || {};
              const needlesName = needlesToNameMap[needlesVal.toLowerCase()] || needlesToNameMap[needlesVal] || needlesVal;
              productData.attributes['Needles'] = needlesName;
            }
            const materialCodeVal = String(getRowVal(row, 'Material Code') ?? '').trim();
            if (materialCodeVal) {
              productData.materialCode = materialCodeVal;
              const existingId = existingByMaterial.get(materialCodeVal.toLowerCase());
              if (!productData.id && existingId) productData.id = existingId;
            }

            const productionTypeVal = String(getRowVal(row, 'Production Type') ?? '').trim().toLowerCase();
            if (productionTypeVal) productData.productionType = productionTypeVal;

            if (!isDesign && !isFinal) {
              const fabricBom = readFabricBom(materialCodeVal, row, bomSheetRows, excelMasters, detailErrors);
              if (fabricBom.length) productData.bom = fabricBom;
              const packaging = readPackagingBom(materialCodeVal, packagingSheetRows, excelMasters, detailErrors);
              if (packaging.length) productData.rawMaterials = packaging;
              const processes = readProcesses(materialCodeVal, processSheetRows, excelMasters, detailErrors);
              if (processes.length) productData.processes = processes;
            }
            const attributes = readItemAttributes(row, excelMasters);
            if (Object.keys(attributes).length) {
              productData.attributes = { ...(productData.attributes || {}), ...attributes };
            }

            if (isProduction) {
              productData.factoryCode = String(getRowVal(row, 'Factory Code') ?? '').trim() || '';
            } else if (isFinal) {
              productData.factoryCode = String(getRowVal(row, 'Factory Code') ?? '').trim() || '';
              productData.description = String(getRowVal(row, 'Description') ?? '').trim() || '';
              if (styleCodeIds.length > 0) {
                productData.styleCodes = styleCodeIds;
                productData.styleCodeSorts = styleCodeSorts;
              }
            } else if (isDesign) {
              productData.name = String(getRowVal(row, 'Name') ?? '').trim() || '';
              productData.softwareCode = (() => {
                const v = getRowVal(row, 'Software Code');
                return v !== undefined && v !== null && String(v).trim() !== '' ? String(v).trim() : undefined;
              })();
              productData.category = resolveCategoryId(String(getRowVal(row, 'Category') ?? ''));
              applySharedOptionalFields(row, productData);
            } else {
              productData.name = String(getRowVal(row, 'Name') ?? '').trim() || '';
              productData.softwareCode = (() => {
                const v = getRowVal(row, 'Software Code');
                return v !== undefined && v !== null && String(v).trim() !== '' ? String(v).trim() : undefined;
              })();
              productData.category = resolveCategoryId(String(getRowVal(row, 'Category') ?? ''));
              productData.factoryCode = String(getRowVal(row, 'Factory Code') ?? '').trim() || '';
              productData.description = String(getRowVal(row, 'Description') ?? '').trim() || '';
              applySharedOptionalFields(row, productData);
              if (styleCodeIds.length > 0) {
                productData.styleCodes = styleCodeIds;
                productData.styleCodeSorts = styleCodeSorts;
              }
            }

            return productData;
          });

          // Role-aligned required-field checks (vendor code optional)
          const validationErrors: string[] = [
            ...detailErrors,
            ...duplicateMaterialCodeErrors(transformedProducts.map((p: any) => String(p.materialCode || ''))),
          ];
          transformedProducts.forEach((p: any, index: number) => {
            const rowLabel = `Row ${index + 1}${p.name ? ` (${p.name})` : ''}`;
            validationErrors.push(...validateItemSelects(validProducts[index], excelMasters, rowLabel));
            const isUpdate = Boolean(p.id);
            if (!isUpdate && !String(p.materialCode || '').trim()) {
              validationErrors.push(`${rowLabel}: Material Code is required for new products`);
            }
            if (isProduction) {
              if (!isUpdate) validationErrors.push(`${rowLabel}: ID is required (production import updates existing products only)`);
            } else if (isFinal) {
              if (!isUpdate) validationErrors.push(`${rowLabel}: ID is required (final import updates existing products only)`);
            } else if (isDesign) {
              if (!isUpdate && !p.category) validationErrors.push(`${rowLabel}: Category is required for new products`);
            } else if (!isUpdate && !p.category) {
              validationErrors.push(`${rowLabel}: Category is required for new products`);
            }
          });
          if (validationErrors.length > 0) {
            toast.error(validationErrors.slice(0, 5).join('\n') + (validationErrors.length > 5 ? `\n...and ${validationErrors.length - 5} more` : ''));
            setImportProgress(null);
            toast.dismiss(loadingToast);
            return;
          }

          setImportProgress(75);
          // For updates (rows with ID), fetch existing product and merge attributes, bom, processes so they are not cleared by backend
          const BATCH_SIZE = 10;
          const toMerge = transformedProducts.filter((p: any) => p.id);
          const existingMap = new Map<string, Product>();
          if (toMerge.length > 0) {
            for (let i = 0; i < toMerge.length; i += BATCH_SIZE) {
              const batch = toMerge.slice(i, i + BATCH_SIZE);
              const fetched = await Promise.all(
                batch.map((p: any) =>
                  axios.get(`${API_ENDPOINTS.products}/${p.id}`).then((r) => r.data).catch(() => null)
                )
              );
              fetched.forEach((existing: Product | null, idx) => {
                const id = batch[idx].id;
                if (existing && id) existingMap.set(id, existing);
              });
            }
          }

          const mergedProducts = transformedProducts.map((productData: any) => {
            const id = productData.id;
            if (!id) return productData;
            const existing = existingMap.get(id);
            if (!existing) return productData;

            // Merge attributes: keep existing, overwrite with Excel (e.g. Needles)
            const mergedAttributes = { ...(existing.attributes || {}) };
            if (productData.attributes && typeof productData.attributes === 'object') {
              Object.assign(mergedAttributes, productData.attributes);
            }
            const payload: any = { ...productData };
            payload.attributes = Object.keys(mergedAttributes).length > 0 ? mergedAttributes : undefined;
            // Keep existing BOM and processes unless the Excel file supplied replacements
            if (productData.bom && productData.bom.length > 0) payload.bom = productData.bom;
            else if (existing.bom && existing.bom.length > 0) payload.bom = existing.bom.map((line: any) => ({
              fabricCatalogId: bomFabricId(line.fabricCatalogId) || String(line.yarnCatalogId || ''),
              fabricName: line.fabricName || '',
              quantity: line.quantity ?? 0,
              ...(line.piecesPerMeter ? { piecesPerMeter: line.piecesPerMeter } : {}),
              sizeLabel: line.sizeLabel || '',
              uom: line.uom || 'CM',
              unitCost: line.unitCost ?? 0,
              ...(line.bomLineId ? { bomLineId: line.bomLineId } : {}),
            })).filter((line: any) => line.fabricCatalogId);
            const existingProcesses = (existing.processes || [])
              .map((line: any) => ({ processId: String(line.processId?.id || line.processId || line.process || '') }))
              .filter((line: any) => line.processId);
            const typeChanged = Boolean(productData.productionType)
              && itemProcessRoute(productData.productionType) !== itemProcessRoute(existing.productionType);
            const importedProcesses = productData.processes && productData.processes.length > 0 ? productData.processes : existingProcesses;
            if (typeChanged && (!productData.processes?.length || sameProcessSequence(importedProcesses, existingProcesses) || sameProcessSequence(importedProcesses, defaultProcessesForType(excelMasters.processes, existing.productionType)))) {
              payload.processes = defaultProcessesForType(excelMasters.processes, productData.productionType);
            } else if (productData.processes && productData.processes.length > 0) payload.processes = productData.processes;
            else if (existingProcesses.length > 0) payload.processes = existingProcesses;
            if (productData.rawMaterials && productData.rawMaterials.length > 0) payload.rawMaterials = productData.rawMaterials;
            else if (existing.rawMaterials && existing.rawMaterials.length > 0) {
              payload.rawMaterials = existing.rawMaterials.map((line: any) => ({
                rawMaterialId: String(line.rawMaterialId?.id || line.rawMaterialId?._id || line.rawMaterialId || ''),
                quantity: line.quantity ?? 0,
                unitCost: line.unitCost ?? 0,
                materialRole: line.materialRole || 'packing',
                ...(line.bomLineId ? { bomLineId: line.bomLineId } : {}),
              })).filter((line: any) => line.rawMaterialId);
            }
            return payload;
          });

          // Send bulk import request (with merged data for updates)
          const response = await axios.post(`${API_ENDPOINTS.products}/bulk-import`, {
            products: mergedProducts,
            batchSize: 50, // You can adjust this if needed
          });

          const { results } = response.data;

          setImportProgress(100);
          setTimeout(() => {
            setImportProgress(null);
            toast.dismiss(loadingToast);

            if (results.failed === 0) {
              toast.success(`Import completed successfully! ${results.created} created, ${results.updated} updated.`);
            } else if (results.created === 0 && results.updated === 0) {
              toast.error(`Import failed for all ${results.failed} products.`);
            } else {
              toast.success(`Import completed: ${results.created} created, ${results.updated} updated, ${results.failed} failed.`);
            }

            // Show detailed errors if any
            if (results.errors && results.errors.length > 0) {
              const errorMessages = results.errors.slice(0, 5).map((err: any) =>
                `${err.productName}: ${err.error}`
              ).join('\n');
              if (results.errors.length > 5) {
                toast.error(`Some products failed to import:\n${errorMessages}\n...and ${results.errors.length - 5} more errors`);
              } else {
                toast.error(`Some products failed to import:\n${errorMessages}`);
              }
            }

            fetchProducts(); // Refresh the list
          }, 500);

        } catch (error: any) {
          setImportProgress(null);
          toast.dismiss(loadingToast);
          console.error('Excel processing error:', error);
          toast.error('Error processing Excel file: ' + (error.message || 'Please check your file format and try again.'));
        }
      };

      reader.readAsArrayBuffer(file);
    } catch (error) {
      setImportProgress(null);
      toast.dismiss(loadingToast);
      toast.error('Error importing products. Please try again.');
    }
  };

  const handleImportByAttributes = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportProgress(0);
    const loadingToast = toast.loading('Importing attributes...');
    
    try {
      const reader = new FileReader();
      reader.onload = async (e) => {
        try {
          const data = new Uint8Array(e.target?.result as ArrayBuffer);
          const workbook = XLSX.read(data, { type: 'array' });

          // Parse Attributes Sheet
          const attributesSheet = workbook.Sheets['Attributes'];
          if (!attributesSheet) {
            throw new Error('Attributes sheet not found in the Excel file');
          }
          const attributesData = XLSX.utils.sheet_to_json<any>(attributesSheet);
          await attachProductIdsByMaterialCode(attributesData);
          console.log('Parsed attributes data:', attributesData);

          // Filter out rows without required fields
          const validAttributes = attributesData.filter((row: any) => {
            return row['Product ID'] && row['Attribute Name'] && row['Attribute Value'];
          });

          if (validAttributes.length === 0) {
            toast.error('No valid attributes found in the Excel file. Please ensure Product ID, Attribute Name, and Attribute Value are provided.');
            setImportProgress(null);
            toast.dismiss(loadingToast);
            return;
          }

          setImportProgress(25);

          // Fetch all attributes to create mapping
          const attributesResponse = await axios.get(`${API_BASE_URL}/product-attributes?page=1&limit=10000`);
          const allAttributes = attributesResponse.data.results || [];
          
          // Build set of valid (attributeName, attributeValue) for validation — we send name → value string, not IDs
          const validAttributeValueSet = new Set<string>();
          allAttributes.forEach((attr: any) => {
            const attrKey = (attr.name ?? '').toString().toLowerCase();
            (attr.optionValues || []).forEach((value: any) => {
              const valueName = (value.name ?? value.value ?? '').toString().trim().toLowerCase();
              if (valueName) validAttributeValueSet.add(`${attrKey}::${valueName}`);
            });
          });

          setImportProgress(50);

          // Group attributes by product ID — pass attribute name → value string (no value IDs)
          const productAttributes: Record<string, Record<string, string>> = {};
          const mappingErrors: string[] = [];

          validAttributes.forEach((row: any) => {
            const productId = row['Product ID'].toString().trim();
            const attributeName = row['Attribute Name'].toString().trim();
            const attributeValue = row['Attribute Value'].toString().trim();
            
            if (attributeName.toLowerCase() === 'mrp') {
              mappingErrors.push(`Product ${productId}: MRP is no longer an attribute. Please use Style Codes sheet instead.`);
              return;
            }
            if (attributeName.toLowerCase() === 'material code') {
              mappingErrors.push(`Product ${productId}: Material Code is a general field. Use the Material Code column on the Products sheet.`);
              return;
            }
            
            // Filter attributes based on user type
            let isAllowed = false;
            if (isProduction) {
              isAllowed = isSharedItemAttribute(attributeName);
            } else if (isFinal) {
              isAllowed = shouldShowAttributeForFinal(attributeName, isFinal);
            } else if (isDesign) {
              isAllowed = shouldShowAttribute(attributeName, isDesign);
            } else {
              isAllowed = true; // Other users can import all attributes
            }

            if (!isAllowed) {
              mappingErrors.push(`Product ${productId}: Attribute "${attributeName}" is not allowed for your user role`);
              return;
            }
            
            if (!productAttributes[productId]) {
              productAttributes[productId] = {};
            }

            // Validate option exists, then store attribute name → value string
            const key = `${attributeName.toLowerCase()}::${attributeValue.toLowerCase()}`;
            if (validAttributeValueSet.has(key)) {
              productAttributes[productId][attributeName] = attributeValue;
            } else {
              mappingErrors.push(`Product ${productId}: Attribute "${attributeName}" with value "${attributeValue}" not found in system`);
            }
          });

          // Show mapping errors if any
          if (mappingErrors.length > 0) {
            const errorMessages = mappingErrors.slice(0, 5).join('\n');
            if (mappingErrors.length > 5) {
              toast.error(`Some attribute mappings failed:\n${errorMessages}\n...and ${mappingErrors.length - 5} more errors`);
            } else {
              toast.error(`Some attribute mappings failed:\n${errorMessages}`);
            }
          }

          setImportProgress(75);

          // Update each product's attributes
          let successCount = 0;
          let errorCount = 0;
          const errors: string[] = [];

          for (const [productId, attributes] of Object.entries(productAttributes)) {
            try {
              await axios.patch(`${API_ENDPOINTS.products}/${productId}`, {
                attributes: attributes
              });
              successCount++;
            } catch (error: any) {
              errorCount++;
              const errorMessage = error.response?.data?.message || error.message || 'Unknown error';
              errors.push(`Product ID ${productId}: ${errorMessage}`);
            }
          }

          setImportProgress(100);
          setTimeout(() => {
            setImportProgress(null);
            toast.dismiss(loadingToast);

            if (errorCount === 0 && mappingErrors.length === 0) {
              toast.success(`Attributes imported successfully for ${successCount} product(s)!`);
            } else if (successCount === 0) {
              toast.error(`Failed to import attributes for all ${errorCount} products.`);
            } else {
              toast.success(`Attributes imported: ${successCount} successful, ${errorCount} failed.`);
            }

            // Show detailed errors if any
            if (errors.length > 0) {
              const errorMessages = errors.slice(0, 5).join('\n');
              if (errors.length > 5) {
                toast.error(`Some attributes failed to import:\n${errorMessages}\n...and ${errors.length - 5} more errors`);
              } else {
                toast.error(`Some attributes failed to import:\n${errorMessages}`);
              }
            }

            fetchProducts(); // Refresh the list
          }, 500);

        } catch (error: any) {
          setImportProgress(null);
          toast.dismiss(loadingToast);
          console.error('Excel processing error:', error);
          toast.error('Error processing Excel file: ' + (error.message || 'Please check your file format and try again.'));
        }
      };

      reader.readAsArrayBuffer(file);
    } catch (error) {
      setImportProgress(null);
      toast.dismiss(loadingToast);
      toast.error('Error importing attributes. Please try again.');
    }
  };

  const handleImportByBOM = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportProgress(0);
    const loadingToast = toast.loading('Importing BOM...');
    
    try {
      const reader = new FileReader();
      reader.onload = async (e) => {
        try {
          const data = new Uint8Array(e.target?.result as ArrayBuffer);
          const workbook = XLSX.read(data, { type: 'array' });

          // Parse BOM Sheet — try exact match, then case-insensitive, then fall back to first sheet
          const sheetNames = workbook.SheetNames;
          if (sheetNames.length === 0) {
            throw new Error('The Excel file contains no sheets');
          }

          let bomSheetName = sheetNames.find((name: string) => name === 'BOM')
            || sheetNames.find((name: string) => name.toLowerCase() === 'bom')
            || sheetNames[0];

          const bomSheet = workbook.Sheets[bomSheetName];
          const rawBomData = XLSX.utils.sheet_to_json<any>(bomSheet);

          // Normalize column headers by trimming whitespace
          const bomData = rawBomData.map((row: any) => {
            const normalized: any = {};
            Object.keys(row).forEach((key) => {
              normalized[key.trim()] = row[key];
            });
            return normalized;
          });
          await attachProductIdsByMaterialCode(bomData);
          console.log('Parsed BOM data:', bomData);

          // Blank export rows (product only) are skipped. A fabric key with no consumption is an error later.
          const validBOM = bomData.filter((row: any) => {
            const fabricName = row['Fabric Name'] || row['Yarn Name'];
            const sortNo = row['Sort No'] || row['Fabric Sort No'] || row['Fabric Master'];
            const fabricId = row['Fabric ID'];
            return row['Product ID'] && (sortNo || fabricId || fabricName);
          });

          if (validBOM.length === 0) {
            toast.error('No valid BOM entries found. Each row needs Product ID, Sort No, and Pcs per meter.');
            setImportProgress(null);
            toast.dismiss(loadingToast);
            return;
          }

          setImportProgress(25);

          // Fetch all fabric catalogs to create mapping
          let allFabricCatalogs: FabricCatalog[] = [];
          let currentPage = 1;
          let hasMore = true;
          
          while (hasMore) {
            const response = await fabricCatalogService.getFabricCatalogs({
              page: currentPage,
              limit: 1000,
              status: 'active'
            });
            
            allFabricCatalogs = [...allFabricCatalogs, ...(response.results || [])];
            
            if (currentPage >= response.totalPages) {
              hasMore = false;
            } else {
              currentPage++;
            }
          }
          
          // Name, id, and sort number all resolve to a fabric catalog id.
          const fabricMapping: Record<string, string> = {};
          const sortMapping: Record<string, string> = {};
          const fabricById: Record<string, FabricCatalog> = {};
          allFabricCatalogs.forEach((fabric: FabricCatalog) => {
            fabricMapping[fabric.name.toLowerCase()] = fabric.id;
            if (fabric.id) {
              fabricMapping[fabric.id.toLowerCase()] = fabric.id;
              fabricById[fabric.id] = fabric;
            }
            if (fabric.fabricSortNo) sortMapping[fabric.fabricSortNo.toLowerCase()] = fabric.id;
          });

          console.log('Fabric mapping created:', fabricMapping);

          setImportProgress(50);

          // Group BOM by product ID and map fabric names to IDs
          const productBOM: Record<string, Array<{
            fabricCatalogId: string;
            fabricName: string;
            quantity: number;
            unitCost?: number;
            piecesPerMeter?: number;
            sizeLabel: string;
            uom: string;
          }>> = {};
          const mappingErrors: string[] = [];

          validBOM.forEach((row: any) => {
            const productId = row['Product ID'].toString().trim();
            const legacyName = (row['Fabric Name'] || row['Yarn Name'] || '').toString().trim();
            const fabricIdCol = row['Fabric ID'] ? row['Fabric ID'].toString().trim() : '';
            const sortNo = (row['Sort No'] || row['Fabric Sort No'] || row['Fabric Master'] || '').toString().trim();
            const pcsCell = row['Pcs per meter'];
            let piecesPerMeter: number | undefined;
            if (pcsCell !== undefined && String(pcsCell).trim() !== '') {
              const parsedPcs = parseFloat(pcsCell);
              if (!Number.isNaN(parsedPcs) && parsedPcs > 0) piecesPerMeter = parsedPcs;
            }
            let quantity = parseFloat(row['Quantity']);
            if (piecesPerMeter && piecesPerMeter > 0) quantity = metresFromPiecesPerMeter(piecesPerMeter);
            const unitCost = row['Unit Cost'] !== undefined && row['Unit Cost'] !== '' ? parseFloat(row['Unit Cost']) : undefined;
            const fabricLabel = sortNo || legacyName || fabricIdCol;

            if (!Number.isFinite(quantity) || quantity < 0) {
              mappingErrors.push(`Product ${productId}: Pcs per meter is missing for "${fabricLabel}"`);
              return;
            }

            let fabricCatalogId = '';
            if (sortNo) {
              fabricCatalogId = sortMapping[sortNo.toLowerCase()] || '';
            } else if (fabricIdCol) {
              fabricCatalogId = fabricMapping[fabricIdCol.toLowerCase()] || fabricIdCol;
            } else if (legacyName) {
              fabricCatalogId = fabricMapping[legacyName.toLowerCase()] || '';
            }

            if (!fabricCatalogId) {
              mappingErrors.push(sortNo
                ? `Sort No "${sortNo}" not found in the fabric catalog`
                : `Fabric "${fabricLabel}" not found in the system`);
              return;
            }

            if (!productBOM[productId]) {
              productBOM[productId] = [];
            }
            const sizeLabel = row['Size'] != null ? String(row['Size']).trim() : '';
            const uomCell = row['UOM'] != null ? String(row['UOM']).trim() : '';
            productBOM[productId].push({
              fabricCatalogId,
              fabricName: fabricById[fabricCatalogId]?.name || legacyName || sortNo,
              quantity,
              sizeLabel,
              uom: uomCell || 'CM',
              ...(piecesPerMeter ? { piecesPerMeter } : {}),
              ...(unitCost != null && !Number.isNaN(unitCost) ? { unitCost } : {}),
            });
          });

          // Show mapping errors if any
          if (mappingErrors.length > 0) {
            const errorMessages = mappingErrors.slice(0, 5).join('\n');
            if (mappingErrors.length > 5) {
              toast.error(`BOM import stopped:\n${errorMessages}\n...and ${mappingErrors.length - 5} more errors`);
            } else {
              toast.error(`BOM import stopped:\n${errorMessages}`);
            }
            setImportProgress(null);
            toast.dismiss(loadingToast);
            return;
          }

          setImportProgress(75);

          // Update each product's BOM
          let successCount = 0;
          let errorCount = 0;
          const errors: string[] = [];

          for (const [productId, bom] of Object.entries(productBOM)) {
            try {
              await axios.patch(`${API_ENDPOINTS.products}/${productId}`, {
                bom: bom
              });
              successCount++;
            } catch (error: any) {
              errorCount++;
              const errorMessage = error.response?.data?.message || error.message || 'Unknown error';
              errors.push(`Product ID ${productId}: ${errorMessage}`);
            }
          }

          setImportProgress(100);
          setTimeout(() => {
            setImportProgress(null);
            toast.dismiss(loadingToast);

            if (errorCount === 0) {
              toast.success(`BOM imported successfully for ${successCount} product(s)!`);
            } else if (successCount === 0) {
              toast.error(`Failed to import BOM for all ${errorCount} products.`);
            } else {
              toast.success(`BOM imported: ${successCount} successful, ${errorCount} failed.`);
            }

            // Show detailed errors if any
            if (errors.length > 0) {
              const errorMessages = errors.slice(0, 5).join('\n');
              if (errors.length > 5) {
                toast.error(`Some BOM entries failed to import:\n${errorMessages}\n...and ${errors.length - 5} more errors`);
              } else {
                toast.error(`Some BOM entries failed to import:\n${errorMessages}`);
              }
            }

            fetchProducts(); // Refresh the list
          }, 500);

        } catch (error: any) {
          setImportProgress(null);
          toast.dismiss(loadingToast);
          console.error('Excel processing error:', error);
          toast.error('Error processing Excel file: ' + (error.message || 'Please check your file format and try again.'));
        }
      };

      reader.readAsArrayBuffer(file);
    } catch (error) {
      setImportProgress(null);
      toast.dismiss(loadingToast);
      toast.error('Error importing BOM. Please try again.');
    }
  };

  const handleImportByProcesses = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportProgress(0);
    const loadingToast = toast.loading('Importing processes...');
    
    try {
      const reader = new FileReader();
      reader.onload = async (e) => {
        try {
          const data = new Uint8Array(e.target?.result as ArrayBuffer);
          const workbook = XLSX.read(data, { type: 'array' });

          // Parse Processes Sheet
          const processesSheet = workbook.Sheets['Processes'];
          if (!processesSheet) {
            throw new Error('Processes sheet not found in the Excel file');
          }
          const processesData = XLSX.utils.sheet_to_json<any>(processesSheet);
          await attachProductIdsByMaterialCode(processesData);
          console.log('Parsed processes data:', processesData);

          // Filter out rows without required fields
          const validProcesses = processesData.filter((row: any) => {
            return row['Product ID'] && row['Process Name'];
          });

          if (validProcesses.length === 0) {
            toast.error('No valid processes found in the Excel file. Please ensure Product ID and Process Name are provided.');
            setImportProgress(null);
            toast.dismiss(loadingToast);
            return;
          }

          setImportProgress(25);

          // Fetch all processes to create mapping
          const processesResponse = await axios.get(`${API_BASE_URL}/processes?page=1&limit=10000`);
          const processes = processesResponse.data.results;
          
          // Create mapping from process name to process ID
          const processMapping: Record<string, string> = {};
          processes.forEach((process: any) => {
            processMapping[process.name.toLowerCase()] = process.id;
          });

          console.log('Process mapping created:', processMapping);

          setImportProgress(50);

          // Group processes by product ID and map process names to IDs
          const productProcesses: Record<string, Array<{processId: string}>> = {};
          const mappingErrors: string[] = [];

          validProcesses.forEach((row: any) => {
            const productId = row['Product ID'].toString().trim();
            const processName = row['Process Name'].toString().trim();
            
            // Map process name to ID
            const processId = processMapping[processName.toLowerCase()];
            
            if (!processId) {
              mappingErrors.push(`Process name "${processName}" not found in the system`);
              return;
            }
            
            if (!productProcesses[productId]) {
              productProcesses[productId] = [];
            }
            productProcesses[productId].push({
              processId: processId
            });
          });

          // Show mapping errors if any
          if (mappingErrors.length > 0) {
            const errorMessages = mappingErrors.slice(0, 5).join('\n');
            if (mappingErrors.length > 5) {
              toast.error(`Some processes not found:\n${errorMessages}\n...and ${mappingErrors.length - 5} more errors`);
            } else {
              toast.error(`Some processes not found:\n${errorMessages}`);
            }
            setImportProgress(null);
            toast.dismiss(loadingToast);
            return;
          }

          setImportProgress(75);

          // Update each product's processes
          let successCount = 0;
          let errorCount = 0;
          const errors: string[] = [];

          for (const [productId, processes] of Object.entries(productProcesses)) {
            try {
              await axios.patch(`${API_ENDPOINTS.products}/${productId}`, {
                processes: processes
              });
              successCount++;
            } catch (error: any) {
              errorCount++;
              const errorMessage = error.response?.data?.message || error.message || 'Unknown error';
              errors.push(`Product ID ${productId}: ${errorMessage}`);
            }
          }

          setImportProgress(100);
          setTimeout(() => {
            setImportProgress(null);
            toast.dismiss(loadingToast);

            if (errorCount === 0) {
              toast.success(`Processes imported successfully for ${successCount} product(s)!`);
            } else if (successCount === 0) {
              toast.error(`Failed to import processes for all ${errorCount} products.`);
            } else {
              toast.success(`Processes imported: ${successCount} successful, ${errorCount} failed.`);
            }

            // Show detailed errors if any
            if (errors.length > 0) {
              const errorMessages = errors.slice(0, 5).join('\n');
              if (errors.length > 5) {
                toast.error(`Some processes failed to import:\n${errorMessages}\n...and ${errors.length - 5} more errors`);
              } else {
                toast.error(`Some processes failed to import:\n${errorMessages}`);
              }
            }

            fetchProducts(); // Refresh the list
          }, 500);

        } catch (error: any) {
          setImportProgress(null);
          toast.dismiss(loadingToast);
          console.error('Excel processing error:', error);
          toast.error('Error processing Excel file: ' + (error.message || 'Please check your file format and try again.'));
        }
      };

      reader.readAsArrayBuffer(file);
    } catch (error) {
      setImportProgress(null);
      toast.dismiss(loadingToast);
      toast.error('Error importing processes. Please try again.');
    }
  };

  const handleImportByStyleCodes = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportProgress(0);
    const loadingToast = toast.loading('Importing style codes...');
    
    try {
      const reader = new FileReader();
      reader.onload = async (e) => {
        try {
          const data = new Uint8Array(e.target?.result as ArrayBuffer);
          const workbook = XLSX.read(data, { type: 'array' });

          // Parse Style Codes Sheet
          const styleCodesSheet = workbook.Sheets['Style Codes'];
          if (!styleCodesSheet) {
            throw new Error('Style Codes sheet not found in the Excel file');
          }
          const styleCodesData = XLSX.utils.sheet_to_json<any>(styleCodesSheet);
          await attachProductIdsByMaterialCode(styleCodesData);
          console.log('Parsed style codes data:', styleCodesData);

          // Filter out rows without required fields
          const validStyleCodes = styleCodesData.filter((row: any) => {
            return row['Product ID'] && row['Style Code'];
          });

          if (validStyleCodes.length === 0) {
            toast.error('No valid style codes found in the Excel file. Please ensure Material Code and Style Code are provided.');
            setImportProgress(null);
            toast.dismiss(loadingToast);
            return;
          }

          setImportProgress(50);

          // Group style code master IDs by product ID
          const masters = await getExcelMasters();
          const styleIds = nameToId(masters.styles);
          const productStyleCodes: Record<string, string[]> = {};
          const productStyleSorts: Record<string, Array<{ styleCode: string; sortNo: number }>> = {};
          const validationErrors: string[] = [];

          validStyleCodes.forEach((row: any) => {
            const productId = row['Product ID'].toString().trim();
            const styleCode = row['Style Code'].toString().trim();
            const styleId = styleIds[styleCode.toLowerCase()];
            if (!styleId) {
              validationErrors.push(`Product ${productId}: Style Code "${styleCode}" is not in the style code master`);
              return;
            }
            let sortNo: number | null = null;
            try {
              sortNo = parseSortNo(row['Sort No']);
            } catch (error) {
              validationErrors.push(`Product ${productId}: ${error instanceof Error ? error.message : 'Invalid Sort No'}`);
              return;
            }
            if (!productStyleSorts[productId]) productStyleSorts[productId] = [];
            if (!productStyleSorts[productId].some((entry) => entry.styleCode === styleId)) {
              productStyleSorts[productId].push({
                styleCode: styleId,
                sortNo: sortNo ?? productStyleSorts[productId].length + 1,
              });
            }
            if (!productStyleCodes[productId]) {
              productStyleCodes[productId] = [];
            }
            if (!productStyleCodes[productId].includes(styleId)) {
              productStyleCodes[productId].push(styleId);
            }
          });

          // Show validation errors if any
          if (validationErrors.length > 0) {
            const errorMessages = validationErrors.slice(0, 5).join('\n');
            if (validationErrors.length > 5) {
              toast.error(`Some style codes have validation errors:\n${errorMessages}\n...and ${validationErrors.length - 5} more errors`);
            } else {
              toast.error(`Some style codes have validation errors:\n${errorMessages}`);
            }
          }

          setImportProgress(75);

          // Update each product's style codes
          let successCount = 0;
          let errorCount = 0;
          const errors: string[] = [];

          for (const [productId, styleCodes] of Object.entries(productStyleCodes)) {
            try {
              await axios.patch(`${API_ENDPOINTS.products}/${productId}`, {
                styleCodes: styleCodes,
                styleCodeSorts: productStyleSorts[productId] || [],
              });
              successCount++;
            } catch (error: any) {
              errorCount++;
              const errorMessage = error.response?.data?.message || error.message || 'Unknown error';
              errors.push(`Product ID ${productId}: ${errorMessage}`);
            }
          }

          setImportProgress(100);
          setTimeout(() => {
            setImportProgress(null);
            toast.dismiss(loadingToast);

            if (errorCount === 0 && validationErrors.length === 0) {
              toast.success(`Style codes imported successfully for ${successCount} product(s)!`);
            } else if (successCount === 0) {
              toast.error(`Failed to import style codes for all ${errorCount} products.`);
            } else {
              toast.success(`Style codes imported: ${successCount} successful, ${errorCount} failed.`);
            }

            // Show detailed errors if any
            if (errors.length > 0) {
              const errorMessages = errors.slice(0, 5).join('\n');
              if (errors.length > 5) {
                toast.error(`Some style codes failed to import:\n${errorMessages}\n...and ${errors.length - 5} more errors`);
              } else {
                toast.error(`Some style codes failed to import:\n${errorMessages}`);
              }
            }

            fetchProducts(); // Refresh the list
          }, 500);

        } catch (error: any) {
          setImportProgress(null);
          toast.dismiss(loadingToast);
          console.error('Excel processing error:', error);
          toast.error('Error processing Excel file: ' + (error.message || 'Please check your file format and try again.'));
        }
      };

      reader.readAsArrayBuffer(file);
    } catch (error) {
      setImportProgress(null);
      toast.dismiss(loadingToast);
      toast.error('Error importing style codes. Please try again.');
    }
  };

  /** Process Excel: export via GET /v1/products/bulk-export → download Excel */
  const handleProcessExcelExport = async () => {
    try {
      setExportProgress(0);
      setIsLoading(true);
      const rows = await productService.bulkExport();
      setExportProgress(50);
      const wb = XLSX.utils.book_new();
      const cols = ['id', 'name', 'knittingCode', 'factoryCode', 'materialCode', 'Needles', 'styleCodeId1', 'styleCodeId2', 'styleCodeId3', 'styleCodeId4', 'styleCodeId5', 'styleCodeId6', 'styleCodeId7', 'styleCodeId8', 'styleCodeId9', 'styleCodeId10'];
      const exportData = rows.map((r: ProductBulkRow) => {
        const row: Record<string, string> = {};
        const src = r as unknown as Record<string, unknown>;
        cols.forEach(c => {
          const nested = src['attributes'];
          const fromAttributes = c === 'Needles' && nested && typeof nested === 'object'
            ? (nested as Record<string, unknown>)[c]
            : undefined;
          const val = fromAttributes != null && String(fromAttributes) !== '' ? fromAttributes : src[c];
          row[c] = val != null ? String(val) : '';
        });
        return row;
      });
      const ws = XLSX.utils.json_to_sheet(exportData);
      XLSX.utils.book_append_sheet(wb, ws, 'Products');
      const buffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      saveAs(blob, `process_excel_products_${new Date().toISOString().split('T')[0]}.xlsx`);
      setExportProgress(100);
      setTimeout(() => { setExportProgress(null); toast.success('Process Excel export completed.'); }, 400);
    } catch (error: any) {
      setExportProgress(null);
      toast.error(error?.message || 'Process Excel export failed.');
    } finally {
      setIsLoading(false);
    }
  };

  /** Process Excel Import: parse Excel → build payload (same shape as PATCH edit: attributes.Needles, styleCodeId1…10) → POST /v1/products/bulk-upsert */
  const handleProcessExcelImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setImportProgress(0);
    const loadingToast = toast.loading('Process Excel: importing...');
    try {
      const data = new Uint8Array(await file.arrayBuffer());
      const workbook = XLSX.read(data, { type: 'array' });
      const sheet = workbook.Sheets['Products'] || workbook.Sheets[workbook.SheetNames[0]];
      if (!sheet) {
        toast.dismiss(loadingToast);
        toast.error('No sheet found in the Excel file.');
        setImportProgress(null);
        return;
      }
      const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
      const getVal = (r: Record<string, unknown>, key: string) => {
        const v = r[key];
        if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim();
        const lower = key.toLowerCase();
        const k = Object.keys(r).find(x => x.trim().toLowerCase() === lower);
        return k != null && r[k] != null && String(r[k]).trim() !== '' ? String(r[k]).trim() : '';
      };
      const products = raw.map(row => {
        const name = getVal(row, 'name');
        const id = getVal(row, 'id');
        const materialCodeValue = getVal(row, 'materialCode') || getVal(row, 'Material Code');
        if (!id && !materialCodeValue) return null;
        const product: Record<string, unknown> = {};
        if (name) product.name = name.trim();
        if (id) product.id = id;
        const knittingCode = getVal(row, 'knittingCode');
        if (knittingCode) product.knittingCode = knittingCode;
        const factoryCode = getVal(row, 'factoryCode');
        if (factoryCode) product.factoryCode = factoryCode;
        const materialCode = getVal(row, 'materialCode') || getVal(row, 'Material Code');
        if (materialCode) product.materialCode = materialCode;
        const attributes: { Needles?: string } = {};
        const Needles = getVal(row, 'Needles');
        if (Needles) attributes.Needles = Needles;
        if (Object.keys(attributes).length > 0) product.attributes = attributes;
        for (let i = 1; i <= 10; i++) {
          const val = getVal(row, `styleCodeId${i}`);
          if (val) product[`styleCodeId${i}`] = val;
        }
        return product;
      }).filter((p): p is Record<string, unknown> => p != null) as unknown as ProductBulkRow[];
      if (products.length === 0) {
        toast.dismiss(loadingToast);
        toast.error('No valid product rows (Material Code required for new products).');
        setImportProgress(null);
        return;
      }

      // For updates (rows with id), fetch existing product and merge attributes, bom, processes so they are not cleared
      const withId = products.filter((p: ProductBulkRow) => p.id);
      const existingById = new Map<string, Product>();
      const BATCH = 10;
      for (let i = 0; i < withId.length; i += BATCH) {
        const batch = withId.slice(i, i + BATCH);
        const results = await Promise.all(
          batch.map((p) =>
            axios.get(`${API_ENDPOINTS.products}/${(p as ProductBulkRow & { id: string }).id}`).then((r) => r.data as Product).catch(() => null)
          )
        );
        results.forEach((ex, idx) => {
          const id = (batch[idx] as ProductBulkRow & { id: string }).id;
          if (ex && id) existingById.set(id, ex);
        });
      }

      const mergedForUpsert = products.map((p) => {
        const row = { ...p } as ProductBulkRow & { bom?: ProductBOM[]; processes?: ProductProcess[] };
        const id = (p as ProductBulkRow & { id?: string }).id;
        if (!id) return row;
        const existing = existingById.get(id);
        if (!existing) return row;
        // Merge attributes so we don't wipe other attributes
        const mergedAttrs = { ...(existing.attributes || {}) };
        if ((p as ProductBulkRow).attributes && typeof (p as ProductBulkRow).attributes === 'object') {
          Object.assign(mergedAttrs, (p as ProductBulkRow).attributes);
        }
        row.attributes = Object.keys(mergedAttrs).length > 0 ? (mergedAttrs as { Needles?: string }) : undefined;
        if (existing.bom?.length) row.bom = existing.bom;
        if (existing.processes?.length) row.processes = existing.processes;
        return row;
      });

      setImportProgress(50);
      const result = await productService.bulkUpsert(mergedForUpsert as ProductBulkRow[], 50);
      setImportProgress(100);
      setTimeout(() => {
        setImportProgress(null);
        toast.dismiss(loadingToast);
        const r = result.results;
        const created = r.created ?? 0;
        const updated = r.updated ?? 0;
        const failed = r.failed ?? 0;
        if (failed === 0) toast.success(`Process Excel: ${created} created, ${updated} updated.`);
        else toast.success(`Process Excel: ${created} created, ${updated} updated, ${failed} failed.`);
        if (r.errors?.length) toast.error(r.errors.slice(0, 3).map((err: any) => err.error || err.productName).join('; '));
        fetchProducts();
      }, 500);
    } catch (err: any) {
      setImportProgress(null);
      toast.dismiss(loadingToast);
      toast.error(err?.message || 'Process Excel import failed.');
    }
  };

  return (
    <div className="main-content !p-[10px]">
      <Seo title="Products"/>

      <div className="bg-white shadow-sm border border-gray-100 mx-0 catalog-list-card">
        <div className="p-[10px] catalog-list-toolbar">
          {/* Header Section */}
          <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
            <div className="flex items-center gap-2">
              <div className="ui-page-accent"></div>
              <h1 className="ui-page-title">Products</h1>
              <span className="ui-page-count">{totalResults}</span>
                <HelpIcon
                  title="Products Management"
                  content={
                    <div className="space-y-4">
                      <div>
                        <h4 className="font-semibold text-lg mb-2">What is this page?</h4>
                        <p className="text-gray-700">
                          This is the Products Management page where you can view, manage, and organize all your products in the system.
                        </p>
                      </div>
                      
                      <div>
                        <h4 className="font-semibold text-lg mb-2">What can you do here?</h4>
                        <ul className="list-disc list-inside space-y-1 text-gray-700">
                          <li><strong>View Products:</strong> Browse all products with pagination and search functionality</li>
                          <li><strong>Add New Product:</strong> Click "Add Product" to create a new product</li>
                          <li><strong>Edit Products:</strong> Click the edit icon next to any product to modify its details</li>
                          <li><strong>Delete Products:</strong> Remove individual products or bulk delete selected ones</li>
                          <li><strong>Search & Filter:</strong> Use the search bar to find specific products by name, style code, or category</li>
                          <li><strong>Export Data:</strong> Export all products or selected products to Excel format</li>
                          <li><strong>Import Data:</strong> Import products from Excel files using templates</li>
                          <li><strong>Bulk Operations:</strong> Select multiple products for bulk export or deletion</li>
                        </ul>
                      </div>
                      
                      <div>
                        <h4 className="font-semibold text-lg mb-2">Advanced Features:</h4>
                        <ul className="list-disc list-inside space-y-1 text-gray-700">
                          <li><strong>Export by Attributes:</strong> Export product attributes for selected products</li>
                          <li><strong>Export by BOM:</strong> Export Bill of Materials for selected products</li>
                          <li><strong>Export by Processes:</strong> Export manufacturing processes for selected products</li>
                          <li><strong>Import Templates:</strong> Download templates for different import types</li>
                        </ul>
                      </div>
                      
                      <div>
                        <h4 className="font-semibold text-lg mb-2">Tips:</h4>
                        <ul className="list-disc list-inside space-y-1 text-gray-700">
                          <li>Use the "Show More" button to access advanced export and import options</li>
                          <li>Click on product names to view detailed analytics</li>
                          <li>Use the pagination controls to navigate through large product lists</li>
                          <li>Download templates before importing to ensure correct data format</li>
                        </ul>
                      </div>
                    </div>
                  }
                />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Search by style code */}
              <div className="relative flex items-center gap-1">
                <div className="relative">
                  <input
                    type="text"
                    className="bg-white border border-gray-200 pl-8 pr-8 py-1.5 text-[11px] rounded focus:ring-0 focus:border-purple-300 w-52 min-w-[140px] placeholder:text-gray-400 transition-all font-medium"
                    placeholder="Search by style code..."
                    value={styleCodeSearch}
                    onChange={(e) => {
                      setStyleCodeSearch(e.target.value);
                      setCurrentPage(1);
                    }}
                    aria-label="Search products by style code"
                  />
                  <i className="ri-barcode-line absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 text-xs" aria-hidden="true"></i>
                  {styleCodeSearch.trim() ? (
                    <button
                      type="button"
                      onClick={() => {
                        setStyleCodeSearch('');
                        setCurrentPage(1);
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 text-xs"
                      aria-label="Clear style code search"
                    >
                      <i className="ri-close-line"></i>
                    </button>
                  ) : null}
                </div>
                {styleCodeSearch.trim() ? (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-purple-50 text-purple-700 border border-purple-100 whitespace-nowrap">
                    Style: {styleCodeSearch.trim()}
                  </span>
                ) : null}
              </div>

              <div className="relative">
                <UiSearchInput
                  placeholder="Search..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>

              <CatalogPageSizeSelect
                value={itemsPerPage}
                onChange={(value) => {
                  setItemsPerPage(value);
                  setCurrentPage(1);
                }}
              />

              <UiButton variant="secondary" icon="ri-file-download-line" onClick={handleDownloadTemplate} disabled={isLoading}>
                Template
              </UiButton>
                <input
                  type="file"
                  ref={fileInputRef}
                  className="hidden"
                  accept=".xlsx,.xls"
                  onChange={handleImport}
                />
                <input
                  type="file"
                  ref={attributesFileInputRef}
                  className="hidden"
                  accept=".xlsx,.xls"
                  onChange={handleImportByAttributes}
                />
                <input
                  type="file"
                  ref={bomFileInputRef}
                  className="hidden"
                  accept=".xlsx,.xls"
                  onChange={handleImportByBOM}
                />
                <input
                  type="file"
                  ref={processesFileInputRef}
                  className="hidden"
                  accept=".xlsx,.xls"
                  onChange={handleImportByProcesses}
                />
                <input
                  type="file"
                  ref={styleCodesFileInputRef}
                  className="hidden"
                  accept=".xlsx,.xls"
                  onChange={handleImportByStyleCodes}
                />
                <input
                  type="file"
                  ref={processExcelFileInputRef}
                  className="hidden"
                  accept=".xlsx,.xls"
                  onChange={handleProcessExcelImport}
                />
              {canImport && (
              <UiButton variant="success" icon="ri-file-excel-2-line" onClick={() => fileInputRef.current?.click()} disabled={isLoading}>
                Import
              </UiButton>
              )}
              {importProgress !== null && (
                <div className="ui-import-progress">
                  <div className="ui-import-progress__bar" style={{ width: `${importProgress}%` }}></div>
                  <span className="ui-import-progress__label">{importProgress}%</span>
                </div>
              )}
              <UiButton variant="primary" icon="ri-download-2-line" onClick={handleExport} disabled={isLoading}>
                Export
              </UiButton>
              {exportProgress !== null && (
                <div className="ui-import-progress">
                  <div className="ui-import-progress__bar" style={{ width: `${exportProgress}%` }}></div>
                  <span className="ui-import-progress__label">{exportProgress}%</span>
                </div>
              )}
              {canDelete && selectedProducts.length > 0 && (
                <UiButton variant="danger" icon="ri-delete-bin-line" onClick={handleBulkDelete} disabled={isLoading}>
                  Delete ({selectedProducts.length})
                </UiButton>
              )}
              {canCreate && (
              <UiButton variant="primary" href="/catalog/items/add" icon="ri-add-line">
                Add Product
              </UiButton>
              )}
              <UiButton variant="secondary" icon="ri-more-line" onClick={() => setShowMoreExports(!showMoreExports)} disabled={isLoading}>
                {showMoreExports ? 'Less' : 'More'}
              </UiButton>
              {showMoreExports && (
                <div className="flex flex-wrap gap-2 mt-2 w-full">
                  <UiButton variant="secondary" icon="ri-download-2-line" onClick={handleExportAll} disabled={isLoading}>
                    Export All
                  </UiButton>
                  <UiButton variant="secondary" icon="ri-download-2-line" onClick={handleExportByAttributes} disabled={isLoading}>
                    Export by Attributes
                  </UiButton>
                  {!isDesign && !isFinal && (
                    <>
                      <UiButton variant="secondary" icon="ri-download-2-line" onClick={handleExportByBOM} disabled={isLoading}>
                        Export by BOM
                      </UiButton>
                      <UiButton variant="secondary" icon="ri-download-2-line" onClick={handleExportByProcesses} disabled={isLoading}>
                        Export by Processes
                      </UiButton>
                    </>
                  )}
                  {canImport && (
                    <UiButton variant="success" icon="ri-file-excel-2-line" onClick={() => attributesFileInputRef.current?.click()} disabled={isLoading}>
                      Import by Attributes
                    </UiButton>
                  )}
                  {!isDesign && !isFinal && (
                    <>
                      <UiButton variant="success" icon="ri-file-excel-2-line" onClick={() => bomFileInputRef.current?.click()} disabled={isLoading}>
                        Import by BOM
                      </UiButton>
                      <UiButton variant="success" icon="ri-file-excel-2-line" onClick={() => processesFileInputRef.current?.click()} disabled={isLoading}>
                        Import by Processes
                      </UiButton>
                    </>
                  )}
                  <UiButton variant="secondary" icon="ri-file-download-line" onClick={handleDownloadAttributesTemplate} disabled={isLoading}>
                    Attributes Template
                  </UiButton>
                  {!isDesign && !isFinal && (
                    <>
                      <UiButton variant="secondary" icon="ri-file-download-line" onClick={handleDownloadBOMTemplate} disabled={isLoading}>
                        BOM Template
                      </UiButton>
                      <UiButton variant="secondary" icon="ri-file-download-line" onClick={handleDownloadProcessesTemplate} disabled={isLoading}>
                        Processes Template
                      </UiButton>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Table Container */}
        <div className="overflow-x-auto min-h-[300px]">
          {isLoading ? (
            <UiListLoading />
          ) : products.length === 0 ? (
            <UiListEmpty
              icon="ri-inbox-line"
              canCreate={canCreate}
              addHref="/catalog/items/add"
              addLabel="Add Product"
            />
          ) : (
            <table className="ui-table w-full border-collapse border border-gray-200">
              <thead>
                <tr className="bg-gray-50/30">
                  <th className="pl-[10px] pr-1 py-3 text-left w-10 border border-gray-200">
                    <input type="checkbox" checked={selectAll} onChange={handleSelectAll} className="rounded border-gray-200 text-purple-600 focus:ring-0 h-3.5 w-3.5" />
                  </th>
                  <th className="px-1.5 py-3 text-left text-[11px] font-bold text-[#495057] uppercase tracking-wider border border-gray-200">Material Code</th>
                  <th className="px-1.5 py-3 text-left text-[11px] font-bold text-[#495057] uppercase tracking-wider border border-gray-200">Name</th>
                  {(!isDesign && !isProduction) || isFinal ? <th className="px-1.5 py-3 text-left text-[11px] font-bold text-[#495057] uppercase tracking-wider border border-gray-200">Style Codes</th> : null}
                  <th className="px-1.5 py-3 text-left text-[11px] font-bold text-[#495057] uppercase tracking-wider border border-gray-200">Category</th>
                  <th className="px-1.5 py-3 text-left text-[11px] font-bold text-[#495057] uppercase tracking-wider border border-gray-200">Factory Code</th>
                  {isFinal && <th className="px-1.5 py-3 text-left text-[11px] font-bold text-[#495057] uppercase tracking-wider border border-gray-200">EAN Code</th>}
                  {isFinal && <th className="px-1.5 py-3 text-left text-[11px] font-bold text-[#495057] uppercase tracking-wider border border-gray-200">Description</th>}
                  {(canUpdate || canDelete) && (
                  <th className="px-1.5 py-3 text-right pr-[10px] text-[11px] font-bold text-[#495057] uppercase tracking-wider border border-gray-200">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {products.map((product) => (
                  <tr key={product.id} className="hover:bg-gray-50/50 transition-colors group">
                    <td className="pl-[10px] pr-1 py-2.5 border border-gray-200">
                      <input type="checkbox" checked={selectedProducts.includes(product.id)} onChange={() => handleProductSelect(product.id)} className="rounded border-gray-200 text-purple-600 focus:ring-0 h-3.5 w-3.5" />
                    </td>
                    <td className="px-1.5 py-2.5 text-[12px] font-bold text-gray-900 border border-gray-200">
                      <Link
                        href={`/analytics/product-analysis/${product.id}`}
                        className="text-purple-600 hover:text-purple-700 transition-colors"
                        aria-label={`View analysis for material code ${product.materialCode || product.name || product.id}`}
                      >
                        {product.materialCode || '-'}
                      </Link>
                    </td>
                    <td className="px-1.5 py-2.5 text-[12px] font-medium text-gray-600 border border-gray-200">{product.name || ''}</td>
                    {(!isDesign && !isProduction) || isFinal ? (
                      <td className="px-1.5 py-2.5 border border-gray-200">
                        {product.styleCodes && product.styleCodes.length > 0 ? (
                          <UiIconButton
                            icon="ri-eye-line"
                            tone="view"
                            title={`View ${product.styleCodes.length} Style Code${product.styleCodes.length > 1 ? 's' : ''}`}
                            aria-label="View style codes"
                            onClick={() => handleViewStyleCodes(product)}
                          />
                        ) : (
                          <span className="text-[12px] text-gray-400">-</span>
                        )}
                      </td>
                    ) : null}
                    <td className="px-1.5 py-2.5 text-[12px] font-semibold text-gray-600 border border-gray-200">{getCategoryName(product.category)}</td>
                    <td className="px-1.5 py-2.5 text-[12px] font-medium text-gray-600 border border-gray-200">{product.factoryCode || ''}</td>
                    {isFinal && <td className="px-1.5 py-2.5 text-[12px] font-medium text-gray-600 border border-gray-200">{product.eanCode || ''}</td>}
                    {isFinal && <td className="px-1.5 py-2.5 text-[12px] font-medium text-gray-400 max-w-xs truncate border border-gray-200" title={product.description || ''}>{product.description || ''}</td>}
                    {(canUpdate || canDelete) && (
                    <td className="px-1.5 py-2.5 text-right pr-[10px] border border-gray-200">
                      <CatalogRowActions
                        segment="items"
                        editHref={`/catalog/items/${product.id}/edit`}
                        onDelete={() => handleDelete(product.id)}
                      />
                    </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <UiPagination
          currentPage={currentPage}
          totalPages={totalPages}
          totalResults={totalResults}
          itemsPerPage={itemsPerPage}
          onPageChange={setCurrentPage}
          className="p-[10px] pt-4 border-t border-gray-100 bg-white"
        />
      </div>

      {/* Style Codes Modal */}
      {isStyleCodesModalOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50" onClick={handleCloseStyleCodesModal}>
          <div className="bg-white rounded-lg shadow-xl max-w-4xl w-full mx-4 max-h-[90vh] overflow-hidden flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center p-[10px] border-b border-gray-200">
              <h2 className="text-sm font-bold text-gray-800">Style Codes - {selectedProductName}</h2>
              <button onClick={handleCloseStyleCodesModal} className="text-gray-500 hover:text-gray-700 transition-colors p-1">
                <i className="ri-close-line text-lg"></i>
              </button>
            </div>
            <div className="p-[10px] overflow-auto">
              {selectedProductStyleCodes.length > 0 ? (
                <table className="w-full border-collapse border border-gray-200">
                  <thead>
                    <tr className="bg-gray-50/30">
                      <th className="px-1.5 py-3 text-left text-[11px] font-bold text-[#495057] uppercase tracking-wider border border-gray-200">Sort No</th>
                      <th className="px-1.5 py-3 text-left text-[11px] font-bold text-[#495057] uppercase tracking-wider border border-gray-200">Style Code</th>
                      <th className="px-1.5 py-3 text-left text-[11px] font-bold text-[#495057] uppercase border border-gray-200">EAN Code</th>
                      <th className="px-1.5 py-3 text-left text-[11px] font-bold text-[#495057] uppercase tracking-wider border border-gray-200">MRP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedProductStyleCodes.map((styleCodeItem, index) => (
                      <tr key={index} className="hover:bg-gray-50/50 border border-gray-200">
                        <td className="px-1.5 py-2.5 text-[12px] font-medium text-gray-900 border border-gray-200">{styleCodeItem.sortNo ?? '-'}</td>
                        <td className="px-1.5 py-2.5 text-[12px] font-medium text-gray-900 border border-gray-200">{styleCodeItem.styleCode || '-'}</td>
                        <td className="px-1.5 py-2.5 text-[12px] font-medium text-gray-900 border border-gray-200">{styleCodeItem.eanCode || '-'}</td>
                        <td className="px-1.5 py-2.5 text-[12px] font-medium text-gray-900 border border-gray-200">{styleCodeItem.mrp !== undefined ? styleCodeItem.mrp : '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="text-center py-8 text-[12px] text-gray-500">No style codes available for this product.</div>
              )}
            </div>
            <div className="flex justify-end p-[10px] border-t border-gray-200">
              <UiButton variant="primary" onClick={handleCloseStyleCodesModal}>
                Close
              </UiButton>
            </div>
          </div>
        </div>
      )}

      <Toaster position="top-right" />
    </div>
  );
};

export default ProductListPage; 