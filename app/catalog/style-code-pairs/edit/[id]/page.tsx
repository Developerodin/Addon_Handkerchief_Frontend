'use client'

import React, { useEffect, useState } from 'react'
import { useRouter, useParams } from 'next/navigation'
import { toast, Toaster } from 'react-hot-toast'
import { styleCodePairsService } from '@/shared/services/styleCodePairsService'
import RequireCrudPermission from '@/shared/components/auth/RequireCrudPermission'
import { CatalogMasterFormPage } from '@/shared/components/catalog/CatalogMasterFormPage'
import { UiFormFooter } from '@/shared/components/ui'
import {
  RawMaterialBomTable,
  RawMaterialBomItem,
} from '@/app/catalog/items/components/RawMaterialBomTable'
import { StyleCodeMultiSelect, SelectedStyleCode } from '../../components/StyleCodeMultiSelect'

type Status = 'active' | 'inactive'

interface FormState {
  pairStyleCode: string
  eanCode: string
  mrp: number | ''
  pack: number | ''
  status: Status
}

/**
 * Edit form for an existing Style Code Pair.
 */
const EditStyleCodePairPage = () => {
  const router = useRouter()
  const params = useParams()
  const id = params?.id as string
  const [form, setForm] = useState<FormState>({
    pairStyleCode: '',
    eanCode: '',
    mrp: '',
    pack: '',
    status: 'active',
  })
  const [selectedStyleCodes, setSelectedStyleCodes] = useState<SelectedStyleCode[]>([])
  const [bomItems, setBomItems] = useState<RawMaterialBomItem[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (id) void loadPair(id)
  }, [id])

  /**
   * Load pair details into the form.
   * @param pairId - Style code pairs id
   */
  const loadPair = async (pairId: string) => {
    try {
      setLoading(true)
      const data = await styleCodePairsService.get(pairId)
      setForm({
        pairStyleCode: data.pairStyleCode,
        eanCode: data.eanCode,
        mrp: data.mrp,
        pack: data.pack ?? '',
        status: data.status,
      })
      const sc = data.styleCodes || []
      let uidCounter = 0
      setSelectedStyleCodes(
        sc
          .map((s) => {
            const uid = `load_${Date.now()}_${++uidCounter}`
            if (typeof s === 'string') {
              return { uid, id: s, styleCode: undefined, eanCode: undefined }
            }
            return {
              uid,
              id: (s as { id?: string }).id || (s as { _id?: string })._id || '',
              styleCode: (s as { styleCode?: string }).styleCode,
              eanCode: (s as { eanCode?: string }).eanCode,
            }
          })
          .filter((x) => x.id)
      )
      const rawBom = data.bom
      if (Array.isArray(rawBom) && rawBom.length > 0) {
        setBomItems(
          rawBom.map((b) => {
            const rm = b.rawMaterial
            const rmId =
              typeof rm === 'string'
                ? rm
                : (rm as { _id?: string })?._id ?? (rm as { id?: string })?.id ?? ''
            const rmName =
              typeof rm === 'object' && rm ? ((rm as { name?: string }).name ?? '') : ''
            return {
              rawMaterialId: rmId,
              rawMaterialName: rmName,
              quantity: Number(b.quantity) ?? 0,
            }
          })
        )
      }
    } catch (error) {
      console.error('Failed to load style code pair', error)
      toast.error('Failed to load style code pair')
      router.push('/catalog/style-code-pairs')
    } finally {
      setLoading(false)
    }
  }

  /**
   * Validate required pair fields before submit.
   */
  const validate = (): boolean => {
    const nextErrors: Record<string, string> = {}
    if (!form.pairStyleCode.trim()) nextErrors.pairStyleCode = 'Pair style code is required'
    if (!form.eanCode.trim()) nextErrors.eanCode = 'EAN is required'
    if (form.mrp === '' || Number(form.mrp) < 0) nextErrors.mrp = 'MRP must be 0 or more'
    if (form.pack === '' || !Number.isInteger(Number(form.pack)) || Number(form.pack) < 1) {
      nextErrors.pack = 'Pack must be an integer ≥ 1'
    }
    if (selectedStyleCodes.length === 0) nextErrors.styleCodes = 'At least one style code is required'
    setErrors(nextErrors)
    return Object.keys(nextErrors).length === 0
  }

  /**
   * Update a single form field and clear its error.
   * @param field - Form field key
   * @param value - New value
   */
  const handleChange = (field: keyof FormState, value: string | number) => {
    setForm((prev) => ({ ...prev, [field]: value }))
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: '' }))
  }

  /**
   * Persist pair updates and return to the list.
   * @param e - Form submit event
   */
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!validate() || !id) return
    try {
      setSubmitting(true)
      const bom = bomItems
        .filter((rm) => rm.rawMaterialId && (rm.quantity ?? 0) >= 0)
        .map((rm) => ({
          rawMaterial: rm.rawMaterialId,
          quantity: Number(rm.quantity),
        }))
      await styleCodePairsService.update(id, {
        pairStyleCode: form.pairStyleCode.trim(),
        eanCode: form.eanCode.trim(),
        mrp: Number(form.mrp),
        pack: Number(form.pack),
        status: form.status,
        styleCodes: selectedStyleCodes.map((s) => s.id),
        // Always send bom so clearing all rows persists (undefined would leave old BOM).
        bom,
      })
      toast.success('Style code pair updated')
      router.push('/catalog/style-code-pairs')
    } catch (error) {
      console.error('Update failed', error)
      toast.error('Failed to update style code pair')
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <CatalogMasterFormPage
        seoTitle="Edit Style Code Pair"
        title="Edit Pair"
        listHref="/catalog/style-code-pairs"
        listLabel="Style Code Pairs"
        currentLabel="Edit Pair"
      >
        <div className="flex items-center justify-center py-16">
          <div className="text-center">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-600 mx-auto mb-4 opacity-60" />
            <p className="text-[11px] text-gray-600">Loading style code pair...</p>
          </div>
        </div>
      </CatalogMasterFormPage>
    )
  }

  return (
    <>
      <Toaster position="top-right" />
      <CatalogMasterFormPage
        seoTitle="Edit Style Code Pair"
        title="Edit Pair"
        listHref="/catalog/style-code-pairs"
        listLabel="Style Code Pairs"
        currentLabel="Edit Pair"
      >
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="form-label required">Pair Style Code</label>
              <input
                type="text"
                className={`form-control ${errors.pairStyleCode ? 'border-red-500' : ''}`}
                value={form.pairStyleCode}
                onChange={(e) => handleChange('pairStyleCode', e.target.value)}
                placeholder="PAIR001"
              />
              {errors.pairStyleCode && (
                <p className="text-xs text-red-500 mt-1">{errors.pairStyleCode}</p>
              )}
            </div>
            <div>
              <label className="form-label required">EAN</label>
              <input
                type="text"
                className={`form-control ${errors.eanCode ? 'border-red-500' : ''}`}
                value={form.eanCode}
                onChange={(e) => handleChange('eanCode', e.target.value)}
                placeholder="EAN9999"
              />
              {errors.eanCode && <p className="text-xs text-red-500 mt-1">{errors.eanCode}</p>}
            </div>
            <div>
              <label className="form-label required">MRP</label>
              <input
                type="number"
                min={0}
                className={`form-control ${errors.mrp ? 'border-red-500' : ''}`}
                value={form.mrp}
                onChange={(e) => handleChange('mrp', e.target.value ? Number(e.target.value) : '')}
                placeholder="500"
              />
              {errors.mrp && <p className="text-xs text-red-500 mt-1">{errors.mrp}</p>}
            </div>
            <div>
              <label className="form-label required">Pack</label>
              <input
                type="number"
                min={1}
                className={`form-control ${errors.pack ? 'border-red-500' : ''}`}
                value={form.pack}
                onChange={(e) => handleChange('pack', e.target.value ? Number(e.target.value) : '')}
                placeholder="2"
              />
              {errors.pack && <p className="text-xs text-red-500 mt-1">{errors.pack}</p>}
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

          <div className={errors.styleCodes ? 'border border-red-200 rounded p-3' : ''}>
            <StyleCodeMultiSelect
              selected={selectedStyleCodes}
              onChange={(items) => {
                setSelectedStyleCodes(items)
                if (errors.styleCodes) setErrors((prev) => ({ ...prev, styleCodes: '' }))
              }}
              disabled={submitting}
            />
            {errors.styleCodes && (
              <p className="text-xs text-red-500 mt-1">{errors.styleCodes}</p>
            )}
          </div>

          <RawMaterialBomTable
            items={bomItems}
            onChange={setBomItems}
            disabled={submitting}
            showRole={false}
          />

          <UiFormFooter
            submitLabel="Update"
            isLoading={submitting}
            onCancel={() => router.push('/catalog/style-code-pairs')}
          />
        </form>
      </CatalogMasterFormPage>
    </>
  )
}

export default function EditStyleCodePairPageWrapper() {
  return (
    <RequireCrudPermission path="Catalog.Style codes" action="update">
      <EditStyleCodePairPage />
    </RequireCrudPermission>
  )
}
