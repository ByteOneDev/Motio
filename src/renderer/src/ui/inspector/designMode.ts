import { createContext, useContext } from 'react'

/**
 * Mode « design » (Grafio : logos, mises en page) : l'inspecteur de Motio est réutilisé pour
 * des images fixes, sans ce qui concerne le temps (durée, apparition, animations, images clés).
 */
export const DesignModeContext = createContext(false)

export const useDesignMode = () => useContext(DesignModeContext)
