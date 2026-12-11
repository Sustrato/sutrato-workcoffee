import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../services/supabase'
import { BellRing, Clock, CheckCircle2, X, Volume2, Edit2 } from 'lucide-react'

interface ReservaVencida {
  id: string
  cliente_id: string
  oficina_asignada: string
  fecha_inicio: string
  fecha_fin: string
  hora_inicio: string
  hora_fin: string
  modalidad: string
  horas_calculadas: number
  monto_total: number
  estado_pago: string
  retirado?: boolean
  clientes_particulares?: {
    nombre_completo: string
    rut: string
    telefono: string
  } | null
}

const STORAGE_KEY_SILENCIADOS = 'sutrato_alertas_oficinas_silenciados'

const leerSilenciadosHoy = (hoyStr: string): Set<string> => {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY_SILENCIADOS)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw) as { fecha?: string; ids?: string[] }
    if (parsed.fecha !== hoyStr || !Array.isArray(parsed.ids)) return new Set()
    return new Set(parsed.ids)
  } catch {
    return new Set()
  }
}

const guardarSilenciadosHoy = (hoyStr: string, ids: Set<string>) => {
  try {
    sessionStorage.setItem(
      STORAGE_KEY_SILENCIADOS,
      JSON.stringify({ fecha: hoyStr, ids: Array.from(ids) })
    )
  } catch {
    // Ignorar errores de almacenamiento
  }
}

export default function AlertaTiempoOficinas() {
  const navigate = useNavigate()
  const [alertasActivas, setAlertasActivas] = useState<ReservaVencida[]>([])
  const [procesandoId, setProcesandoId] = useState<string | null>(null)
  const [audioHabilitado, setAudioHabilitado] = useState(true)

  const audioCtxRef = useRef<AudioContext | null>(null)
  const idsNotificadosRef = useRef<Set<string>>(new Set())
  const idsSilenciadosRef = useRef<Set<string>>(new Set())
  const fechaActualRef = useRef<string>('')

  const obtenerAudioContext = useCallback(() => {
    if (!audioCtxRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      audioCtxRef.current = new AudioCtx()
    }
    if (audioCtxRef.current.state === 'suspended') {
      void audioCtxRef.current.resume()
    }
    return audioCtxRef.current
  }, [])

  const reproducirZumbidoCiber = useCallback(() => {
    try {
      const ctx = obtenerAudioContext()
      const notas = [880, 1174.66, 880, 1318.51]
      notas.forEach((frecuencia, idx) => {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()

        osc.type = 'sawtooth'
        osc.frequency.setValueAtTime(frecuencia, ctx.currentTime + idx * 0.16)

        gain.gain.setValueAtTime(0.001, ctx.currentTime + idx * 0.16)
        gain.gain.exponentialRampToValueAtTime(0.24, ctx.currentTime + idx * 0.16 + 0.03)
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.16 + 0.15)

        osc.connect(gain)
        gain.connect(ctx.destination)

        osc.start(ctx.currentTime + idx * 0.16)
        osc.stop(ctx.currentTime + idx * 0.16 + 0.16)
      })
    } catch (err) {
      console.warn('Audio en espera de interacción del usuario:', err)
    }
  }, [obtenerAudioContext])

  const silenciarIds = useCallback((ids: string[]) => {
    ids.forEach((id) => idsSilenciadosRef.current.add(id))
    if (fechaActualRef.current) {
      guardarSilenciadosHoy(fechaActualRef.current, idsSilenciadosRef.current)
    }
  }, [])

  useEffect(() => {
    const desbloquearAudio = () => {
      try {
        obtenerAudioContext()
        setAudioHabilitado(true)
      } catch {
        // Ignorar
      }
      window.removeEventListener('click', desbloquearAudio)
    }
    window.addEventListener('click', desbloquearAudio)
    return () => {
      window.removeEventListener('click', desbloquearAudio)
      if (audioCtxRef.current) {
        void audioCtxRef.current.close()
        audioCtxRef.current = null
      }
    }
  }, [obtenerAudioContext])

  const revisarTiemposVencidos = useCallback(async () => {
    const ahora = new Date()
    const hoyStr = ahora.toLocaleDateString('en-CA', { timeZone: 'America/Santiago' })
    if (fechaActualRef.current !== hoyStr) {
      fechaActualRef.current = hoyStr
      idsSilenciadosRef.current = leerSilenciadosHoy(hoyStr)
    }

    const horaActualStr = ahora.toLocaleTimeString('es-CL', {
      timeZone: 'America/Santiago',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    })

    const { data, error } = await supabase
      .from('uso_oficinas_particulares')
      .select(`
        id,
        cliente_id,
        oficina_asignada,
        fecha_inicio,
        fecha_fin,
        hora_inicio,
        hora_fin,
        modalidad,
        horas_calculadas,
        monto_total,
        estado_pago,
        retirado,
        clientes_particulares (
          nombre_completo,
          rut,
          telefono
        )
      `)
      .eq('modalidad', 'Por hora')
      .eq('retirado', false)
      .neq('estado_pago', 'Cancelado')
      .lte('fecha_inicio', hoyStr)

    if (error || !data) return

    const vencidasHoy = (data as unknown as ReservaVencida[]).filter((r) => {
      if (idsSilenciadosRef.current.has(r.id) || r.retirado) return false
      const fFin = (r.fecha_fin || r.fecha_inicio)?.split('T')[0]
      if (fFin !== hoyStr) return false
      if (!r.hora_fin) return false

      const hFin = r.hora_fin.substring(0, 5)
      return horaActualStr >= hFin
    })

    setAlertasActivas(vencidasHoy)

    const hayNueva = vencidasHoy.some((r) => !idsNotificadosRef.current.has(r.id))
    if (hayNueva && audioHabilitado) {
      vencidasHoy.forEach((r) => idsNotificadosRef.current.add(r.id))
      reproducirZumbidoCiber()
    }
  }, [audioHabilitado, reproducirZumbidoCiber])

  useEffect(() => {
    void revisarTiemposVencidos()
    const intervalo = setInterval(() => {
      void revisarTiemposVencidos()
    }, 15000)

    const canal = supabase
      .channel('global:alerta_tiempo_oficinas')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'uso_oficinas_particulares' },
        () => {
          void revisarTiemposVencidos()
        }
      )
      .subscribe()

    return () => {
      clearInterval(intervalo)
      void supabase.removeChannel(canal)
    }
  }, [revisarTiemposVencidos])

  const handleMarcarRetirado = async (reserva: ReservaVencida) => {
    setProcesandoId(reserva.id)
    try {
      const { error } = await supabase
        .from('uso_oficinas_particulares')
        .update({ retirado: true })
        .eq('id', reserva.id)

      if (error) {
        console.error('No se pudo actualizar retirado en Supabase:', error)
        return
      }

      silenciarIds([reserva.id])
      setAlertasActivas((prev) => prev.filter((item) => item.id !== reserva.id))
    } finally {
      setProcesandoId(null)
    }
  }

  const handleIrAEditar = async (reserva: ReservaVencida) => {
    setProcesandoId(reserva.id)
    try {
      silenciarIds([reserva.id])
      if (reserva.estado_pago !== 'Cancelado') {
        await supabase
          .from('uso_oficinas_particulares')
          .update({ estado_pago: 'Pendiente', retirado: false })
          .eq('id', reserva.id)
      }
      setAlertasActivas((prev) => prev.filter((item) => item.id !== reserva.id))
      navigate('/oficinas-fisicas/particulares')
    } finally {
      setProcesandoId(null)
    }
  }

  if (alertasActivas.length === 0) return null

  return (
    <div className="fixed inset-0 z-[10000] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl border-2 border-[#C5A059]">
        {/* Cabecera estilo ciber */}
        <div className="bg-[#181818] text-white px-6 py-4 flex items-center justify-between border-b border-[#C5A059]/40">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-2xl bg-[#C5A059] text-slate-950 animate-bounce">
              <BellRing size={22} />
            </span>
            <div>
              <h3 className="font-black text-base tracking-wide text-[#C5A059] uppercase">
                Aviso de Tiempo Cumplido
              </h3>
              <p className="text-[11px] text-neutral-300">
                Verifica si el cliente se retiró o si continúa en la oficina
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={reproducirZumbidoCiber}
            title="Volver a sonar timbre"
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-[#C5A059] transition"
          >
            <Volume2 size={18} />
          </button>
        </div>

        {/* Lista de clientes cuyo tiempo terminó */}
        <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
          {alertasActivas.map((reserva) => {
            const nombreCliente = reserva.clientes_particulares?.nombre_completo || 'Cliente particular'
            const montoActual = Number(reserva.monto_total || 0)

            return (
              <div
                key={reserva.id}
                className="rounded-2xl border-2 border-amber-300 bg-amber-50/80 p-4 space-y-3 shadow-sm"
              >
                <div className="bg-white border border-amber-200 rounded-xl p-3.5">
                  <p className="text-sm font-black text-slate-900 leading-snug">
                    ⏰ <span className="text-[#b59049]">{nombreCliente}</span> de{' '}
                    <span className="underline decoration-[#C5A059] decoration-2">{reserva.oficina_asignada}</span>{' '}
                    ya terminó su agenda de horas.
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Horario agendado: <strong>{reserva.hora_inicio.substring(0, 5)} a {reserva.hora_fin.substring(0, 5)} hrs</strong> ({reserva.horas_calculadas}h) · Tel: {reserva.clientes_particulares?.telefono || '—'}
                  </p>
                </div>

                <div className="flex items-center justify-between bg-white px-3.5 py-2 rounded-xl border border-slate-200 text-xs">
                  <span className="text-slate-600">
                    Pago actual:{' '}
                    <strong className={reserva.estado_pago === 'Pagado' ? 'text-emerald-700' : 'text-amber-700'}>
                      {reserva.estado_pago}
                    </strong>
                  </span>
                  <span className="font-black text-slate-900 flex items-center gap-1">
                    <Clock size={13} className="text-rose-600" />
                    Acumulado: ${montoActual.toLocaleString('es-CL')}
                  </span>
                </div>

                {/* Solo Ya se retiró (verde) y Ajustar / Cobrar al salir (blanco) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={procesandoId === reserva.id}
                    onClick={() => void handleMarcarRetirado(reserva)}
                    className="flex items-center justify-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-bold py-2.5 px-3 rounded-xl text-xs shadow transition"
                  >
                    <CheckCircle2 size={15} />
                    Ya se retiró
                  </button>

                  <button
                    type="button"
                    disabled={procesandoId === reserva.id}
                    onClick={() => void handleIrAEditar(reserva)}
                    className="flex items-center justify-center gap-1.5 bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-800 border border-slate-300 font-bold py-2.5 px-3 rounded-xl text-xs shadow-2xs transition"
                  >
                    <Edit2 size={14} /> Ajustar / Cobrar al salir
                  </button>
                </div>
              </div>
            )
          })}
        </div>

        {/* Pie */}
        <div className="bg-slate-50 px-6 py-3 border-t border-slate-200 flex justify-between items-center text-[11px] text-slate-500">
          <span>Monitoreo activo en todas las pantallas</span>
          <button
            type="button"
            onClick={() => {
              silenciarIds(alertasActivas.map((a) => a.id))
              setAlertasActivas([])
            }}
            className="inline-flex items-center gap-1 font-bold text-slate-700 hover:text-slate-950"
          >
            <X size={14} /> Silenciar todo
          </button>
        </div>
      </div>
    </div>
  )
}