import { useCallback, useEffect, useState } from 'react'
import { FilePlus2, FileText, LoaderCircle, Save } from 'lucide-react'
import type { Editor } from '@tiptap/react'
import ContractRichTextEditor from '../components/ContractRichTextEditor'
import {
  DEFAULT_CONTRACT_TEMPLATE,
  getActiveContractTemplate,
  getContractTemplates,
  saveContractTemplate,
  type ContractTemplate,
} from '../services/contracts'

const VARIABLES = [
  'cliente_nombre',
  'razon_social',
  'rut',
  'direccion',
  'plan',
  'frecuencia',
  'valor_neto',
  'iva',
  'total',
  'fecha_inicio',
  'fecha_firma',
  'representante_legal',
  'rut_representante',
  'giro',
  'medio_pago',
  'contacto',
  'correo_arrendatario',
  'mes_año',
]

export default function PlantillaContrato() {
  const [template, setTemplate] = useState<ContractTemplate | null>(null)
  const [templates, setTemplates] = useState<ContractTemplate[]>([])
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('')
  const [title, setTitle] = useState<string>('')
  const [editor, setEditor] = useState<Editor | null>(null)
  const [content, setContent] = useState(DEFAULT_CONTRACT_TEMPLATE)
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    Promise.all([getActiveContractTemplate(), getContractTemplates().catch(() => [])])
      .then(([activeTemplate, list]) => {
        if (!active) return
        setTemplate(activeTemplate)
        setTemplates(list)
        setSelectedTemplateId(activeTemplate.id)
        setTitle(activeTemplate.title ?? '')
        setContent(activeTemplate.content)
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : 'No se pudo cargar la plantilla.',
          )
        }
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const handleEditorReady = useCallback((instance: Editor | null) => {
    setEditor(instance)
  }, [])

  function handleCreateNewTemplate() {
    setSelectedTemplateId('')
    setTemplate(null)
    setTitle('')
    setContent(DEFAULT_CONTRACT_TEMPLATE)
    setMessage('Modo nueva plantilla: ponle un nombre y guarda para agregarla sin modificar las anteriores.')
    setError('')
  }

  function handleSelectSavedTemplate(id: string) {
    setSelectedTemplateId(id)
    const found = templates.find((item) => item.id === id)
    if (!found) return
    setTemplate(found)
    setTitle(found.title ?? '')
    setContent(found.content)
    setMessage('')
    setError('')
  }

  async function saveTemplate() {
    setIsSaving(true)
    setError('')
    setMessage('')
    try {
      const saved = await saveContractTemplate(content, title)
      setTemplate(saved)
      setTitle(saved.title ?? title)
      const updatedList = await getContractTemplates().catch(() => templates)
      setTemplates(updatedList)
      setSelectedTemplateId(saved.id)
      setMessage(
        `Nueva plantilla "${saved.title || 'Sin título'}" guardada (v${saved.version}). Las plantillas anteriores se mantienen intactas.`,
      )
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : 'No se pudo guardar la plantilla.',
      )
    } finally {
      setIsSaving(false)
    }
  }

  function insertVariable(variable: string) {
    editor?.chain().focus().insertContent(`{{${variable}}}`).run()
  }

  if (isLoading) {
    return (
      <div className="flex min-h-64 items-center justify-center gap-2 text-sm text-slate-500">
        <LoaderCircle className="animate-spin" size={18} /> Cargando plantilla...
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-lg bg-primary-50 text-primary-700">
            <FileText size={21} />
          </span>
          <div>
            <h1 className="text-xl font-semibold text-slate-900">
              Plantillas de contrato
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Cada plantilla nueva se guarda aparte manteniendo las anteriores disponibles.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleCreateNewTemplate}
            disabled={isSaving}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <FilePlus2 size={16} />
            Nueva plantilla
          </button>
          <button
            type="button"
            onClick={() => void saveTemplate()}
            disabled={isSaving}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary-600 px-4 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-60"
          >
            <Save size={16} />
            {isSaving ? 'Guardando...' : 'Guardar plantilla'}
          </button>
        </div>
      </header>

      {(error || message) && (
        <p
          role={error ? 'alert' : 'status'}
          className={`rounded-md px-4 py-3 text-sm ${
            error ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'
          }`}
        >
          {error || message}
        </p>
      )}

      <section className="grid gap-4 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="template-title"
            className="block text-xs font-semibold uppercase tracking-wide text-slate-500"
          >
            Nombre de la plantilla
          </label>
          <input
            id="template-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ej: Oficina Virtual Mensual / Convenio CORFO"
            className="mt-1.5 h-10 w-full rounded-md border border-slate-300 px-3 text-sm text-slate-800 focus:border-primary-500 focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="saved-template-select"
            className="block text-xs font-semibold uppercase tracking-wide text-slate-500"
          >
            Cargar plantilla guardada
          </label>
          <select
            id="saved-template-select"
            value={selectedTemplateId}
            onChange={(e) => handleSelectSavedTemplate(e.target.value)}
            className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:border-primary-500 focus:outline-none"
          >
            <option value="">
              {templates.length === 0
                ? `${template?.title || 'Plantilla base'} (v${template?.version ?? 0})`
                : '-- Seleccionar plantilla guardada --'}
            </option>
            {templates.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title || `Plantilla v${item.version}`} (v{item.version})
              </option>
            ))}
          </select>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_240px]">
        <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 text-sm">
            <span className="font-semibold text-slate-800">
              {title.trim() || template?.title || 'Nueva plantilla'}
            </span>
            <span className="text-slate-500">
              {template ? `Versión ${template.version}` : 'Nueva'}
            </span>
          </div>
          <div className="p-4">
            <ContractRichTextEditor
              content={content}
              onUpdate={setContent}
              onEditorReady={handleEditorReady}
            />
          </div>
        </section>

        <aside className="h-fit rounded-lg border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-800">Variables disponibles</h2>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            Pulsa una variable para insertarla al final de la selección.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {VARIABLES.map((variable) => (
              <button
                key={variable}
                type="button"
                onClick={() => insertVariable(variable)}
                className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] text-slate-700 hover:border-primary-300 hover:bg-primary-50"
              >
                {`{{${variable}}}`}
              </button>
            ))}
          </div>
        </aside>
      </div>
    </div>
  )
}