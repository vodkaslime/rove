import type { Json } from './document.js'

export const propertyTypes = ['text', 'number', 'boolean', 'date', 'list', 'select'] as const
export type PropertyType = typeof propertyTypes[number]
export interface PropertyDefinition { type: PropertyType; options?: string[] }
export type PropertyDefinitions = Record<string, PropertyDefinition>
const invalid = 'Use up to 128 named property definitions with supported types and unique choice values.'

export function validatePropertyDefinitions(value: unknown): asserts value is PropertyDefinitions {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length > 128) throw new Error(invalid)
  for (const [name, definition] of Object.entries(value)) {
    if (!name.trim() || name !== name.trim() || name.length > 128 || /[\x00-\x1f]/.test(name)
      || ['__proto__', 'constructor', 'prototype'].includes(name) || !definition || typeof definition !== 'object'
      || Array.isArray(definition) || !propertyTypes.includes(definition.type)
      || Object.keys(definition).some(key => !['type', 'options'].includes(key))) throw new Error(invalid)
    if (definition.type === 'select') {
      if (!Array.isArray(definition.options) || !definition.options.length || definition.options.length > 128
        || definition.options.some((option: unknown) => typeof option !== 'string' || !option.trim() || option.length > 256 || /[\x00-\x1f]/.test(option))
        || new Set(definition.options).size !== definition.options.length) throw new Error(invalid)
    } else if (definition.options !== undefined) throw new Error(invalid)
  }
}

/** Calendar dates stay local strings. Never round-trip them through a timezone. */
export function calendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number) as [number, number, number]
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  return year > 0 && month >= 1 && month <= 12 && day >= 1
    && day <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]!
}

export function propertyPresentation(value: Json | undefined, definition?: PropertyDefinition) {
  const fallback = typeof value === 'string' ? 'text' : typeof value === 'number' ? 'number'
    : typeof value === 'boolean' ? 'boolean' : Array.isArray(value) && value.every(item => typeof item === 'string') ? 'list' : 'source'
  if (!definition) return { type: fallback, mismatch: false } as const
  const compatible = definition.type === 'date' ? typeof value === 'string' && (!value || calendarDate(value))
    : definition.type === 'select' ? typeof value === 'string' : definition.type === fallback
  return { type: compatible ? definition.type : fallback, mismatch: !compatible }
}

export function initialPropertyValue(type: PropertyType): Json {
  return type === 'number' ? 0 : type === 'boolean' ? false : type === 'list' ? [] : ''
}
