import { useEffect, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { io } from "socket.io-client"
import { useMonitoringSession } from "../stores/monitoringSession"
import type { StreamState, StreamStatus, TelemetryEvent } from "../types/liveTelemetry"

const capacity = 320
const path = "/telemetry/socket.io/"

export function useLiveTelemetry(onLive?: (events: TelemetryEvent[]) => void) {
  const token = useMonitoringSession((state) => state.token)
  const generation = useMonitoringSession((state) => state.generation)
  const queries = useQueryClient()
  const [stream, setStream] = useState<StreamState>("connecting")
  const [service, setService] = useState("")
  const [paused, setPaused] = useState(false)
  const [events, setEvents] = useState<TelemetryEvent[]>([])
  const [dropped, setDropped] = useState(0)
  const selected = useRef(service)
  const pausedRef = useRef(paused)
  const onLiveRef = useRef(onLive)
  const rows = useRef(new Map<string, TelemetryEvent>())
  const updateFilter = useRef<(() => void) | null>(null)
  const updateFeed = useRef<(() => void) | null>(null)

  useEffect(() => { onLiveRef.current = onLive }, [onLive])
  useEffect(() => {
    selected.current = service
    updateFilter.current?.()
    updateFeed.current?.()
  }, [service])
  useEffect(() => {
    pausedRef.current = paused
    if (!paused) updateFeed.current?.()
  }, [paused])

  useEffect(() => {
    if (!token) return
    const buffer = rows.current
    buffer.clear()
    setEvents([])
    setDropped(0)
    setStream("connecting")
    let feedTimer: number | undefined
    let subscribeTimer: number | undefined
    let reconnectTimer: number | undefined
    let terminal = false
    let filterVersion = 0
    const socket = io({
      path, transports: ["websocket"], auth: { token }, autoConnect: false,
      reconnection: true, reconnectionDelay: 700, reconnectionDelayMax: 6000,
      timeout: 6000,
    })

    function refreshFeed() {
      if (feedTimer !== undefined || pausedRef.current) return
      feedTimer = window.setTimeout(() => {
        feedTimer = undefined
        if (!pausedRef.current) setEvents([...buffer.values()].reverse())
      }, 125)
    }
    updateFeed.current = refreshFeed

    function updateStatus(status: StreamStatus) {
      setDropped(status.dropped)
      setStream(status.redisReady ? "live" : "source-offline")
    }

    function subscribe() {
      window.clearTimeout(subscribeTimer)
      if (!socket.connected) return
      const requested = selected.current
      const version = ++filterVersion
      socket.timeout(4000).emit("telemetry:subscribe", { services: requested ? [requested] : [] },
        (err: Error | null, status?: StreamStatus & { ok: boolean; code?: string }) => {
          if (version !== filterVersion || requested !== selected.current || !socket.connected) return
          if (status?.ok) updateStatus(status)
          else if (err || status?.code === "rate_limited") {
            subscribeTimer = window.setTimeout(subscribe, 500)
          } else setStream("denied")
        })
    }
    updateFilter.current = () => {
      window.clearTimeout(subscribeTimer)
      subscribeTimer = window.setTimeout(subscribe, 350)
    }

    socket.on("connect", subscribe)
    function reconnect() {
      if (terminal) return
      setStream("reconnecting")
      if (!socket.active) {
        window.clearTimeout(reconnectTimer)
        reconnectTimer = window.setTimeout(() => socket.connect(), 3000)
      }
    }
    socket.on("disconnect", reconnect)
    socket.on("connect_error", (error: Error & { data?: { code?: string } }) => {
      if (error.data?.code === "forbidden") {
        terminal = true
        buffer.clear()
        setEvents([])
        setStream("denied")
        socket.disconnect()
      } else reconnect()
    })
    socket.on("telemetry:revoked", () => {
      terminal = true
      buffer.clear()
      setEvents([])
      setStream("denied")
      socket.disconnect()
      useMonitoringSession.getState().end(generation)
      queries.removeQueries({ queryKey: ["observability", generation] })
    })
    socket.on("telemetry:status", updateStatus)
    socket.on("telemetry:events", (packet: { replay: boolean; events: TelemetryEvent[] }, acknowledge?: () => void) => {
      if (!packet || !Array.isArray(packet.events) || packet.events.length > 64) {
        acknowledge?.()
        return
      }
      const added: TelemetryEvent[] = []
      for (const event of packet.events) {
        if (!event || event.version !== 1 || typeof event.eventId !== "string" || buffer.has(event.eventId) ||
          (selected.current && event.service !== selected.current)) continue
        buffer.set(event.eventId, event)
        added.push(event)
      }
      while (buffer.size > capacity) buffer.delete(buffer.keys().next().value!)
      acknowledge?.()
      if (added.length) refreshFeed()
      if (!packet.replay && added.length) {
        if (!pausedRef.current) onLiveRef.current?.(added)
        if (added.some((event) => event.type === "service.status_changed")) {
          void queries.invalidateQueries({ queryKey: ["observability", generation, "topology"] })
        }
      }
    })
    socket.connect()
    return () => {
      updateFilter.current = null
      updateFeed.current = null
      socket.removeAllListeners()
      socket.disconnect()
      window.clearTimeout(feedTimer)
      window.clearTimeout(subscribeTimer)
      window.clearTimeout(reconnectTimer)
      buffer.clear()
    }
  }, [token, generation, queries])

  return {
    stream: token ? stream : "locked" as const,
    events: token ? events : [],
    dropped, service, setService, paused, setPaused,
  }
}
