"use client"
import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast, Toaster } from 'react-hot-toast'
import { styleCodeService } from '@/shared/services/styleCodeService'
import { excelErrorMessage } from '../components/styleCodeExcel'
import { API_BASE_URL } from '@/shared/data/utilities/api'
// Packaging materials are hidden for now.
// import { RawMaterialBomTable, RawMaterialBomItem } from '@/app/catalog/items/components/RawMaterialBomTable'
import RequireCrudPermission from '@/shared/components/auth/RequireCrudPermission'
import { CatalogMasterFormPage } from '@/shared/components/catalog/CatalogMasterFormPage'
import { UiFormFooter } from '@/shared/components/ui'

type Status = 'active' | 'inactive'

interface FormState {
  styleCode: string
  eanCode: string
  mrp: number | ''
  brand: string
  status: Status
}

const AddStyleCodePage = () => {
  const router = useRouter()
  const [brandOptions, setBrandOptions] = useState<string[]>([])
  const [form, setForm] = useState<FormState>({
    styleCode: '',
    eanCode: '',
    mrp: '',
    brand: '',
    status: 'active',
  })
  // const [bomItems, setBomItems] = useState<RawMaterialBomItem[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)

  const validate = (): boolean => {
    const nextErrors: Record<string, string> = {}
    if (!form.styleCode.trim()) nextErrors.styleCode = 'Style code is required'
    if (form.mrp !== '' && Number(form.mrp) < 0) nextErrors.mrp = 'MRP must be 0 or more'
    setErrors(nextErrors)
    return Object.keys(nextErrors).length === 0
  }

  const handleChange = (field: keyof FormState, value: string | number) => {
    setForm((prev) => ({ ...prev, [field]: value }))
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: '' }))
    }
  }

  useEffect(() => {
    const fetchBrandPack = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/product-attributes?limit=1000`)
        if (!res.ok) throw new Error('Failed to fetch attributes')
        const data = await res.json()
        const attributes = data?.results || []
        const getValues = (name: string) =>
          attributes
            .filter((attr: any) => (attr?.name || '').toLowerCase() === name.toLowerCase())
            .flatMap((attr: any) => attr?.optionValues || [])
            .map((val: any) => val?.name)
            .filter((v: any) => typeof v === 'string' && v.trim().length > 0)
        setBrandOptions(getValues('Brand'))
      } catch (error) {
        console.error('Failed to load brand/pack options', error)
      }
    }
    fetchBrandPack()
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!validate()) return
    try {
      setSubmitting(true)
      // const bom =
      //   bomItems
      //     .filter((rm) => rm.rawMaterialId && (rm.quantity ?? 0) >= 0)
      //     .map((rm) => ({
      //       rawMaterial: rm.rawMaterialId,
      //       quantity: Number(rm.quantity),
      //     })) || undefined
      await styleCodeService.create({
        styleCode: form.styleCode.trim(),
        eanCode: form.eanCode.trim(),
        mrp: form.mrp === '' ? null : Number(form.mrp),
        brand: form.brand.trim() || undefined,
        status: form.status,
        // ...(bom.length > 0 && { bom }),
      })
      toast.success('Style code created')
      router.push('/catalog/style-codes')
    } catch (error) {
      console.error('Create failed', error)
      toast.error(excelErrorMessage(error, 'Failed to create style code'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <Toaster position="top-right" />
      <CatalogMasterFormPage
        seoTitle="Add Style Code"
        title="Add Style Code"
        listHref="/catalog/style-codes"
        listLabel="Style codes"
        currentLabel="Add Style Code"
      >
        <form onSubmit={handleSubmit} className="catalog-form-grid-1 w-full">
          <div className="grid w-full grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="form-label required">Style Code</label>
              <input
                type="text"
                className={`form-control ${errors.styleCode ? 'border-red-500' : ''}`}
                value={form.styleCode}
                onChange={(e) => handleChange('styleCode', e.target.value)}
                placeholder="SC-001"
              />
              {errors.styleCode && <p className="text-xs text-red-500 mt-1">{errors.styleCode}</p>}
            </div>
            <div>
              <label className="form-label">EAN</label>
              <input
                type="text"
                className={`form-control ${errors.eanCode ? 'border-red-500' : ''}`}
                value={form.eanCode}
                onChange={(e) => handleChange('eanCode', e.target.value)}
                placeholder="EAN123"
              />
              {errors.eanCode && <p className="text-xs text-red-500 mt-1">{errors.eanCode}</p>}
            </div>
            <div>
              <label className="form-label">MRP</label>
              <input
                type="number"
                min={0}
                className={`form-control ${errors.mrp ? 'border-red-500' : ''}`}
                value={form.mrp}
                onChange={(e) => handleChange('mrp', e.target.value === '' ? '' : Number(e.target.value))}
                placeholder="199"
              />
              {errors.mrp && <p className="text-xs text-red-500 mt-1">{errors.mrp}</p>}
            </div>
            <div>
              <label className="form-label">Brand</label>
              <select
                className="form-select"
                value={form.brand}
                onChange={(e) => handleChange('brand', e.target.value)}
              >
                <option value="">Select brand</option>
                {brandOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
                {form.brand && !brandOptions.includes(form.brand) && (
                  <option value={form.brand}>{form.brand}</option>
                )}
              </select>
            </div>
            <div>
              <label className="form-label">Status</label>
              <select
                className="form-select"
                value={form.status}
                onChange={(e) => handleChange('status', e.target.value)}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>

          {/* Packaging materials are hidden for now.
          <RawMaterialBomTable
            items={bomItems}
            onChange={setBomItems}
            disabled={submitting}
            showRole={false}
          />
          */}

          <UiFormFooter
            submitLabel="Create"
            isLoading={submitting}
            onCancel={() => router.push('/catalog/style-codes')}
          />
        </form>
      </CatalogMasterFormPage>
    </>
  )
}

export default function AddStyleCodePageWrapper() {
  return (
    <RequireCrudPermission path="Catalog.Style codes" action="create">
      <AddStyleCodePage />
    </RequireCrudPermission>
  )
}
