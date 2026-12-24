import { createContext } from 'react'
import type { Snapshot } from '../../../shared/model'
export const ArchiveContext = createContext<Snapshot | undefined>(undefined)
