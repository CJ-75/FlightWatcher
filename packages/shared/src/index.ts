export * from './types'
export * from './api/client'
export * from './inspireMerge'
export * from './auth/createSupabaseAuth'
export * from './auth/authContract'
export * from './i18n/translations'
export * from './storage/kv'
export * from './dates/presets'
export * from './cities'
export * from './airportsBundle'
export * from './countries'
export * from './cityImages'
export * from './cityUnsplash'
export * from './airlines'
export * from './deals/format'
export * from './deals/hotelReviews'
export * from './deals/hotelMaps'
export * from './deals/inspireSeed'
export * from './deals/occasionIcons'
export * from './deals/tripPartyPrice'
export * from './deals/carrierBooking'
export * from './deals/airportDistance'
export * from './deals/stayPipeline'
export * from './deals/stayTime'
export * from './deals/flightReturnAsk'
export * from './deals/settleHotelBooking'
export * from './deals/hotelPriceCopy'
export * from './planner/partyMode'
export * from './planner/copy'
export * from './planner/proposalAvailability'
export * from './planner/flightTicketCopy'
export * from './planner/tripDetailView'
export * from './planner/programmeTimeline'
export * from './planner/tripItemsToItinerary'
export * from './planner/trackTripDetail'
export * from './favorites/archive'
export * from './activities/labels'
export * from './activities/format'
export * from './activities/types'
export * from './activities/step'
export * from './activities/platform'
export * from './activities/owner'
export * from './activities/workspaces'
export * from './places/linkParse'
export * from './places/openingHours'
export * from './design/tokens'
export * from './design/tailwindPreset'
export * from './design/photoTitleFont'
export * from './itineraries/types'
export * from './itineraries/labels'
export * from './itineraries/popIndex'
export * from './itineraries/popSeo'
export * from './itineraries/popContent'
export * from './itineraries/textSanitize'
export * from './itineraries/publishRules'
export * from './itineraries/catalogFeed'
export * from './itineraries/coverFocal'
export * from './itineraries/coverResolve'
export * from './itineraries/detailView'
export * from './itineraries/parcoursCities'
export * from './parcours/createAccess'
// Avoid clashing with itineraries/coverResolve.isRemoteHttpMediaUrl (stricter)
export {
  guessImageContentType,
  guessImageFileName,
  isLocalMediaUri,
  mediaDisplayUrl,
  supabaseTransformUrl,
  createMediaStorage,
  parseMediaProviderId,
  createApiMediaStorage,
  createSupabaseMediaStorage,
  ensureRemoteMediaUrl,
  ensureRemoteMediaUrls,
} from './media'
export type {
  MediaDisplayOpts,
  MediaKind,
  MediaProviderId,
  MediaStorage,
  MediaUploadInput,
  MediaUploadResult,
  MediaUploadSource,
  CreateMediaStorageOptions,
  ApiMediaStorageOptions,
  SupabaseMediaStorageOptions,
} from './media'
export * from './onboarding'
