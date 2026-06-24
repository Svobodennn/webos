import { useCallback, useEffect, useRef, useState } from 'react'
import type { AppProps } from '../os/types'
import s from './CalculatorApp.module.css'

/**
 * CalculatorApp — a standard 4-function calculator. PURE local state: it never
 * touches the OS store or localStorage. windowId is unused (one calculator is
 * indistinguishable from another), so it is destructured to nothing per the
 * strict noUnusedParameters rule (matches About/Settings idiom).
 *
 * State machine:
 *   display      — the string currently shown
 *   accumulator  — the left-hand operand stored when an operator was pressed
 *   pendingOp    — the operator awaiting its second operand
 *   overwrite    — true right after an operator/equals, so the next digit
 *                  starts a fresh number instead of appending
 *   errored      — true after a divide-by-zero / non-finite result; locks input
 *                  until AC/C or a digit resets it
 */

type Op = '+' | '-' | '*' | '/'

interface CalcState {
  display: string
  accumulator: number | null
  pendingOp: Op | null
  overwrite: boolean
  errored: boolean
}

const INITIAL: CalcState = {
  display: '0',
  accumulator: null,
  pendingOp: null,
  overwrite: true,
  errored: false,
}

const ERROR = 'Error'

/** Operator glyphs shown on the keys, mapped to the internal op. */
const OP_GLYPH: Record<Op, string> = { '+': '+', '-': '−', '*': '×', '/': '÷' }
const OP_LABEL: Record<Op, string> = { '+': 'Add', '-': 'Subtract', '*': 'Multiply', '/': 'Divide' }

/**
 * Format a number for display: drop floating-point noise by rounding to ~10
 * significant digits, strip trailing zeros, and never surface NaN/Infinity.
 */
function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return ERROR
  if (n === 0) return '0' // normalises -0
  // toPrecision tames 0.1 + 0.2 style noise; parseFloat strips trailing zeros.
  const rounded = parseFloat(n.toPrecision(10))
  if (!Number.isFinite(rounded)) return ERROR
  const str = String(rounded)
  // String() switches to exponential notation for |n| >= 1e21 or |n| < 1e-6.
  // Those tokens are NOT plain decimals, so the char-by-char editors
  // (inputDigit/inputDot/inputDelete) would corrupt them into garbage like
  // '1e-85'. Lock such results into the error state instead of surfacing an
  // editable exponential string — same UX as divide-by-zero (clears on AC/C).
  if (str.includes('e') || str.includes('E')) return ERROR
  return str
}

/** Apply a pending binary op. Returns ERROR-producing NaN on divide-by-zero. */
function compute(a: number, op: Op, b: number): number {
  switch (op) {
    case '+':
      return a + b
    case '-':
      return a - b
    case '*':
      return a * b
    case '/':
      return b === 0 ? NaN : a / b
  }
}

function inputDigit(state: CalcState, digit: string): CalcState {
  if (state.errored) {
    return { ...INITIAL, display: digit, overwrite: false }
  }
  if (state.overwrite) {
    return { ...state, display: digit, overwrite: false }
  }
  // Guard against multiple leading zeros: '0' then '5' -> '5'.
  if (state.display === '0') {
    return { ...state, display: digit }
  }
  return { ...state, display: state.display + digit }
}

function inputDot(state: CalcState): CalcState {
  if (state.errored) {
    return { ...INITIAL, display: '0.', overwrite: false }
  }
  if (state.overwrite) {
    return { ...state, display: '0.', overwrite: false }
  }
  if (state.display.includes('.')) return state
  return { ...state, display: state.display + '.' }
}

function inputOperator(state: CalcState, op: Op): CalcState {
  if (state.errored) return state
  const current = parseFloat(state.display)
  // Chained ops: if an op is already pending and the user typed a new operand
  // (not still in overwrite), fold the previous op first.
  if (state.pendingOp !== null && state.accumulator !== null && !state.overwrite) {
    const result = compute(state.accumulator, state.pendingOp, current)
    if (!Number.isFinite(result)) {
      return { ...INITIAL, display: ERROR, errored: true }
    }
    return {
      display: formatNumber(result),
      accumulator: result,
      pendingOp: op,
      overwrite: true,
      errored: false,
    }
  }
  return {
    display: state.display,
    accumulator: current,
    pendingOp: op,
    overwrite: true,
    errored: false,
  }
}

function inputEquals(state: CalcState): CalcState {
  if (state.errored) return state
  if (state.pendingOp === null || state.accumulator === null) return state
  const current = parseFloat(state.display)
  const result = compute(state.accumulator, state.pendingOp, current)
  if (!Number.isFinite(result)) {
    return { ...INITIAL, display: ERROR, errored: true }
  }
  return {
    display: formatNumber(result),
    accumulator: null,
    pendingOp: null,
    overwrite: true,
    errored: false,
  }
}

function inputNegate(state: CalcState): CalcState {
  if (state.errored) return state
  const value = parseFloat(state.display)
  if (value === 0) return state
  return { ...state, display: formatNumber(-value) }
}

function inputPercent(state: CalcState): CalcState {
  if (state.errored) return state
  const value = parseFloat(state.display)
  return { ...state, display: formatNumber(value / 100), overwrite: false }
}

/** Backspace: drop the last char, or reset to '0' when one char remains. */
function inputDelete(state: CalcState): CalcState {
  if (state.errored) return INITIAL
  if (state.overwrite) return state
  const next = state.display.slice(0, -1)
  if (next === '' || next === '-') {
    return { ...state, display: '0', overwrite: true }
  }
  return { ...state, display: next }
}

/** Clear current entry (C): zero the display but keep accumulator/pendingOp. */
function inputClearEntry(state: CalcState): CalcState {
  if (state.errored) return INITIAL
  return { ...state, display: '0', overwrite: true }
}

/** Reset all (AC). */
function inputAllClear(): CalcState {
  return INITIAL
}

export function CalculatorApp({}: AppProps) {
  const [state, setState] = useState<CalcState>(INITIAL)
  const rootRef = useRef<HTMLDivElement>(null)

  // The clear key is AC at rest (initial '0', nothing entered) and C once the
  // user has started entering a number.
  const showAC = state.display === '0' && state.accumulator === null && !state.errored
  const clearLabel = showAC ? 'AC' : 'C'

  const handleClear = useCallback(() => {
    setState((st) => {
      const isAC = st.display === '0' && st.accumulator === null && !st.errored
      return isAC ? inputAllClear() : inputClearEntry(st)
    })
  }, [])

  // Focus the calc root on mount so keydown events target the listening element
  // immediately — otherwise the window root holds focus and keystrokes bubble
  // past this descendant, leaving the keyboard dead until the user clicks in.
  // (Window.tsx's focus effect skips re-yanking once this subtree holds focus.)
  useEffect(() => {
    rootRef.current?.focus()
  }, [])

  // Keyboard handling mirrors the button paths exactly via the same reducers.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key
      if (k >= '0' && k <= '9') {
        setState((st) => inputDigit(st, k))
      } else if (k === '.') {
        setState(inputDot)
      } else if (k === '+' || k === '-' || k === '*' || k === '/') {
        setState((st) => inputOperator(st, k))
      } else if (k === 'Enter' || k === '=') {
        setState(inputEquals)
      } else if (k === 'Backspace') {
        setState(inputDelete)
      } else if (k === 'Escape') {
        setState(inputAllClear)
      } else if (k === '%') {
        setState(inputPercent)
      } else {
        return
      }
      e.preventDefault()
    }
    const node = rootRef.current
    if (!node) return
    node.addEventListener('keydown', onKeyDown)
    return () => node.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <div className={s.calc} ref={rootRef} tabIndex={0}>
      <div className={s.display} role="status" aria-live="polite" aria-label="Result">
        {state.display}
      </div>

      <div className={s.keys}>
        <button type="button" className={s.fn} aria-label={clearLabel === 'AC' ? 'All clear' : 'Clear entry'} onClick={handleClear}>
          {clearLabel}
        </button>
        <button type="button" className={s.fn} aria-label="Toggle sign" onClick={() => setState(inputNegate)}>
          {'±'}
        </button>
        <button type="button" className={s.fn} aria-label="Percent" onClick={() => setState(inputPercent)}>
          %
        </button>
        <OperatorKey op="/" active={state.pendingOp === '/'} onPress={setState} />

        <DigitKey d="7" onPress={setState} />
        <DigitKey d="8" onPress={setState} />
        <DigitKey d="9" onPress={setState} />
        <OperatorKey op="*" active={state.pendingOp === '*'} onPress={setState} />

        <DigitKey d="4" onPress={setState} />
        <DigitKey d="5" onPress={setState} />
        <DigitKey d="6" onPress={setState} />
        <OperatorKey op="-" active={state.pendingOp === '-'} onPress={setState} />

        <DigitKey d="1" onPress={setState} />
        <DigitKey d="2" onPress={setState} />
        <DigitKey d="3" onPress={setState} />
        <OperatorKey op="+" active={state.pendingOp === '+'} onPress={setState} />

        <button
          type="button"
          className={s.zero}
          aria-label="Zero"
          onClick={() => setState((st) => inputDigit(st, '0'))}
        >
          0
        </button>
        <button type="button" className={s.digit} aria-label="Decimal point" onClick={() => setState(inputDot)}>
          .
        </button>
        <button type="button" className={s.equals} aria-label="Equals" onClick={() => setState(inputEquals)}>
          =
        </button>
      </div>
    </div>
  )
}

type Setter = (updater: (st: CalcState) => CalcState) => void

function DigitKey({ d, onPress }: { d: string; onPress: Setter }) {
  return (
    <button type="button" className={s.digit} aria-label={d} onClick={() => onPress((st) => inputDigit(st, d))}>
      {d}
    </button>
  )
}

function OperatorKey({ op, active, onPress }: { op: Op; active: boolean; onPress: Setter }) {
  return (
    <button
      type="button"
      className={s.op}
      data-active={active}
      aria-pressed={active}
      aria-label={OP_LABEL[op]}
      onClick={() => onPress((st) => inputOperator(st, op))}
    >
      {OP_GLYPH[op]}
    </button>
  )
}
