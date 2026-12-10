import type { DataTableAsyncResult, DataTableState } from '@/components/data-table'
import { SortOrder, toApiListDto, toDataTableResult, type ApiListResult } from '@/lib/api-types'
import { apiClient } from '@/lib/api-client'
import type { Customer } from '@/types/customer'
import type {
  CreateProductPayload,
  Product,
  ProductBrand,
  ProductCategory,
  ProductDeviceHistory,
  ProductDeviceHistoryPeriod,
  UpdateProductManagementPayload,
  UpdateProductPayload,
} from '@/types/product'

type ProductRecord = {
  id: string
  name: string
  customerId: string
  organizationId?: string
  customerName?: string | null
  customer?: Customer
  scope?: Product['scope']
  productType?: Product['productType']
  locations?: Product['locations']
  variants?: Product['variants']
  modifierGroups?: Product['modifierGroups']
  productTypes?: Product['productTypes']
  attachmentId?: string | null
  imageUrl?: string | null
  vatRate?: Product['vatRate']
  description?: string | null
  isOnline?: boolean
  isInStore?: boolean
  isActive?: boolean
  isSellable?: boolean
  brandId?: string | null
  brand?: ProductBrand | null
  status?: Product['status']
  isArchived?: boolean
  isDeleted?: boolean
  createdAt: string
  updatedAt?: string
}

type ProductDeviceHistoryPeriodRecord = {
  id: string
  productId: string
  deviceId: string
  assignedAt: string
  unassignedAt?: string | null
}

type ProductDeviceHistoryRecord = {
  id: string
  productId: string
  deviceId: string
  product: ProductRecord
  status: ProductDeviceHistory['status']
  assignedAt: string
  unassignedAt?: string | null
  history?: ProductDeviceHistoryPeriodRecord[]
}

const PRODUCTS_LIST_URL = '/products/list'

export function toProduct(record: ProductRecord): Product {
  return {
    id: record.id,
    name: record.name,
    customer: record.customer ?? { id: record.customerId, name: '', type: 'CUSTOMER' as Customer['type'] },
    customerId: record.customerId,
    organizationId: record.organizationId ?? record.customerId,
    customerName: record.customerName ?? record.customer?.name ?? null,
    scope: record.scope ?? 'ALL',
    productType: record.productType ?? null,
    productTypes: record.productTypes ?? [],
    attachmentId: record.attachmentId ?? null,
    imageUrl: record.imageUrl ?? null,
    vatRate: record.vatRate ?? null,
    description: record.description ?? null,
    isOnline: record.isOnline ?? false,
    isInStore: record.isInStore ?? true,
    isActive: record.isActive ?? record.status === 'ACTIVE',
    isSellable: record.isSellable ?? true,
    currency: record.customer?.currency ?? null,
    locations: record.locations ?? [],
    variants: record.variants ?? [],
    modifierGroups: record.modifierGroups ?? [],
    brand: record.brand ?? null,
    status: record.isDeleted ? 'DELETED' : record.isArchived ? 'ARCHIVED' : record.status,
    isArchived: record.isArchived,
    isDeleted: record.isDeleted,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  }
}

function toProductDeviceHistoryPeriod(record: ProductDeviceHistoryPeriodRecord): ProductDeviceHistoryPeriod {
  return {
    id: record.id,
    productId: record.productId,
    deviceId: record.deviceId,
    assignedAt: record.assignedAt,
    unassignedAt: record.unassignedAt ?? null,
  }
}

function toProductDeviceHistory(record: ProductDeviceHistoryRecord): ProductDeviceHistory {
  return {
    id: record.id,
    productId: record.productId,
    deviceId: record.deviceId,
    product: toProduct(record.product),
    status: record.status,
    assignedAt: record.assignedAt,
    unassignedAt: record.unassignedAt ?? null,
    history: (record.history ?? []).map(toProductDeviceHistoryPeriod),
  }
}

function toProductsListPayload(tableState: DataTableState<Product>, hiddenFilters?: Record<string, unknown>) {
  const f = tableState.filters as Record<string, string[] | undefined>
  const single = (key: string) => f[key]?.[0]

  return toApiListDto(tableState, {
    status: f.status,
    customerId: single('customerId'),
    brandId: single('brandId'),
    deviceId: single('deviceId'),
    ...hiddenFilters,
  })
}

export const productsListConfig = {
  url: PRODUCTS_LIST_URL,
  toPayload: toProductsListPayload,
  toResult: (result: ApiListResult<unknown>) => toProductsTableResult(result as ApiListResult<ProductRecord>),
}

export const deviceProductHistoryListConfig = {
  url: (deviceId: string) => `/devices/${deviceId}/products/history/list`,
  toPayload: (tableState: DataTableState<ProductDeviceHistory>, hiddenFilters?: Record<string, unknown>) =>
    toApiListDto(tableState, hiddenFilters),
  toResult: (result: ApiListResult<unknown>) =>
    toProductDeviceHistoryTableResult(result as ApiListResult<ProductDeviceHistoryRecord>),
}

export function toProductsTableResult(result: ApiListResult<ProductRecord>): DataTableAsyncResult<Product> {
  return toDataTableResult({ ...result, items: result.items.map(toProduct) })
}

export function toProductDeviceHistoryTableResult(
  result: ApiListResult<ProductDeviceHistoryRecord>,
): DataTableAsyncResult<ProductDeviceHistory> {
  return toDataTableResult({ ...result, items: result.items.map(toProductDeviceHistory) })
}

export async function getProductBrandsRequest(customerId?: string): Promise<ProductBrand[]> {
  return apiClient.get<ProductBrand[]>('/products/brands', { params: { customerId } })
}

export async function getProductFilterOptionsRequest(
  filter: 'customer' | 'brand',
  search: string,
  page: number,
  filters?: Record<string, unknown>,
) {
  return apiClient.post<{ items: { id: string; label: string }[]; total: number }>('/products/list/filters', {
    filter,
    filters,
    search: search.trim() || undefined,
    page,
    limit: 20,
    order: SortOrder.asc,
  })
}

export async function getPurchasedProductOptionsRequest(search: string, page = 1, customerId?: string) {
  const result = await apiClient.post<ApiListResult<ProductRecord>>('/products/list', {
    search: search.trim() || undefined,
    page,
    limit: 20,
    filters: customerId ? { customerId } : {},
  })
  return { items: result.items.map((product) => ({ id: product.id, label: product.name })), total: result.total }
}

export async function createProductBrandRequest(payload: { customerId: string; name: string }): Promise<ProductBrand> {
  return apiClient.post<ProductBrand>('/products/brands', payload)
}

export async function getProductsRequest(
  tableState: DataTableState<Product>,
  hiddenFilters?: Record<string, unknown>,
): Promise<DataTableAsyncResult<Product>> {
  const result = await apiClient.post<ApiListResult<ProductRecord>>(
    productsListConfig.url,
    productsListConfig.toPayload(tableState, hiddenFilters),
  )
  return toProductsTableResult(result)
}

export async function getDeviceProductHistoryRequest(
  deviceId: string,
  tableState: DataTableState<ProductDeviceHistory>,
): Promise<DataTableAsyncResult<ProductDeviceHistory>> {
  const result = await apiClient.post<ApiListResult<ProductDeviceHistoryRecord>>(
    deviceProductHistoryListConfig.url(deviceId),
    deviceProductHistoryListConfig.toPayload(tableState),
  )
  return toProductDeviceHistoryTableResult(result)
}

export async function getProductRequest(productId: string): Promise<Product> {
  const product = await apiClient.get<ProductRecord>(`/products/${productId}/management`)
  return toProduct(product)
}

export async function getProductManagementRequest(productId: string, customerId: string): Promise<Product> {
  const product = await apiClient.get<ProductRecord>(`/products/${productId}/management?customerId=${encodeURIComponent(customerId)}`)
  return toProduct(product)
}

export async function getProductCategoriesRequest(customerId: string): Promise<ProductCategory[]> {
  return apiClient.get<ProductCategory[]>(`/products/types/management?customerId=${encodeURIComponent(customerId)}`)
}

export async function getProductCategoriesListRequest(
  tableState: DataTableState<ProductCategory>,
): Promise<DataTableAsyncResult<ProductCategory>> {
  const result = await apiClient.post<ApiListResult<ProductCategory>>(
    '/products/types/list',
    toApiListDto(tableState),
  )
  return toDataTableResult(result)
}

export async function reorderProductCategoriesRequest(customerId: string, categoryIds: string[]): Promise<ProductCategory[]> {
  return apiClient.post<ProductCategory[]>(`/products/types/reorder?customerId=${encodeURIComponent(customerId)}`, { categoryIds })
}

export async function createProductCategoryRequest(
  customerId: string,
  input: { name: string; vatRate: number },
): Promise<ProductCategory> {
  return apiClient.post<ProductCategory>(`/products/types?customerId=${encodeURIComponent(customerId)}`, input)
}

export async function updateProductCategoryRequest(
  category: ProductCategory,
  input: { name: string; vatRate: number; isActive: boolean; position: number },
): Promise<ProductCategory> {
  const customerId = category.customerId
  if (!customerId) throw new Error('The category customer is missing.')
  return apiClient.patch<ProductCategory>(
    `/products/types/${encodeURIComponent(category.id)}/management?customerId=${encodeURIComponent(customerId)}`,
    input,
  )
}

export async function uploadProductImageRequest(productId: string, customerId: string, file: File): Promise<{ attachmentId: string; imageUrl: string }> {
  const form = new FormData()
  form.append('file', file)
  return apiClient.post<{ attachmentId: string; imageUrl: string }>(`/products/${encodeURIComponent(productId)}/image?customerId=${encodeURIComponent(customerId)}`, form)
}

export async function uploadProductCategoryImageRequest(categoryId: string, customerId: string, file: File): Promise<{ attachmentId: string; imageUrl: string }> {
  const form = new FormData()
  form.append('file', file)
  return apiClient.post<{ attachmentId: string; imageUrl: string }>(`/products/types/${encodeURIComponent(categoryId)}/image?customerId=${encodeURIComponent(customerId)}`, form)
}

export async function beautifyCatalogImageRequest(input: {
  mode: 'edit' | 'generate'
  prompt: string
  customerId: string
  attachmentId?: string
  file?: File
}): Promise<{ imageBase64: string; mimeType: string }> {
  const form = new FormData()
  form.append('mode', input.mode)
  form.append('prompt', input.prompt)
  if (input.attachmentId) form.append('attachmentId', input.attachmentId)
  if (input.file) form.append('file', input.file)
  return apiClient.post<{ imageBase64: string; mimeType: string }>(`/products/images/beautify?customerId=${encodeURIComponent(input.customerId)}`, form)
}

export async function updateProductManagementRequest(product: Product, payload: UpdateProductManagementPayload): Promise<Product> {
  const customerId = product.customerId ?? product.organizationId ?? product.customer.id
  const result = await apiClient.patch<ProductRecord>(
    `/products/${product.id}/management?customerId=${encodeURIComponent(customerId)}`,
    payload,
  )
  return toProduct(result)
}

export async function updateProductScopeRequest(product: Product, scope: 'ALL' | 'SPECIFIC', locationIds: string[]) {
  const customerId = product.customerId ?? product.organizationId ?? product.customer.id
  const result = await apiClient.patch<ProductRecord>(`/products/${product.id}/scope?customerId=${encodeURIComponent(customerId)}`, { scope, locationIds })
  return toProduct(result)
}

export async function setAyanaProductStatusRequest(product: Product, isActive: boolean) {
  const customerId = product.customerId ?? product.organizationId ?? product.customer.id
  const result = await apiClient.patch<ProductRecord>(`/products/${product.id}/status?customerId=${encodeURIComponent(customerId)}`, { isActive })
  return toProduct(result)
}

export async function createProductRequest(payload: CreateProductPayload): Promise<Product> {
  const product = await apiClient.post<ProductRecord>('/products', payload)
  return toProduct(product)
}

export async function updateProductRequest(productId: string, payload: UpdateProductPayload): Promise<Product> {
  const product = await apiClient.patch<ProductRecord>(`/products/${productId}`, payload)
  return toProduct(product)
}

export async function setProductStatusRequest(
  productId: string,
  status: Extract<Product['status'], 'ACTIVE' | 'DISABLED'>,
): Promise<Product> {
  const product = await apiClient.patch<ProductRecord>(`/products/${productId}/status`, { status })
  return toProduct(product)
}

export async function archiveProductRequest(productId: string): Promise<Product> {
  const product = await apiClient.post<ProductRecord>(`/products/${productId}/archive`)
  return toProduct(product)
}

export async function unarchiveProductRequest(productId: string): Promise<Product> {
  const product = await apiClient.post<ProductRecord>(`/products/${productId}/unarchive`)
  return toProduct(product)
}

export async function deleteProductsRequest(productIds: string[]): Promise<void> {
  await apiClient.delete('/products', { ids: productIds })
}

export async function assignProductDeviceRequest(productId: string, deviceId: string): Promise<void> {
  await apiClient.post(`/products/${productId}/devices`, { deviceId })
}

export async function unassignProductDeviceRequest(productId: string, deviceId: string): Promise<void> {
  await apiClient.delete(`/products/${productId}/devices/${deviceId}`)
}
