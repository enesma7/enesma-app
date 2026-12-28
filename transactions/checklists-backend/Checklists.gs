/**
 * ENESMA Transaction Center checklist templates.
 * Paste this file over Checklists.gs in the existing Apps Script project "Transaction Center Backend".
 * Place it after Code.gs so addItems_ can be wrapped. Do not create a second Apps Script project.
 * After pasting, Deploy > Manage deployments > Edit > New version. The /exec URL stays the same.
 *
 * Code.gs addItems_ should also apply park rules when it writes new rows:
 *   req: parkReq_(t, x.code, x.req)
 * and after the template loop:
 *   applyParkNotRequired_(t);
 * The wrap at the bottom of this file covers addItems_ when those two lines are not yet in Code.gs.
 */

var CHECKLISTS = {
  // C.A.R. 'Residential Listing 1-4 Units' checklist (Agent Hub), LISTING DOCUMENTS ONLY (items 1-18).
  listing: [
    {"title": "Property Profile", "forms": "Listing Documents", "req": true, "code": "L_PROPERTY_PROFILE"},
    {"title": "Comparative Market Analysis - CMA", "forms": "Listing Documents", "req": true, "code": "L_COMPARATIVE_MARKET_ANALYSIS_"},
    {"title": "Sellers Net Sheet - Signed by Seller(s)", "forms": "Listing Documents", "req": true, "code": "L_SELLERS_NET_SHEET_SIGNED_BY_"},
    {"title": "Agency Disclosure - AD", "forms": "Listing Documents", "req": true, "code": "L_AGENCY_DISCLOSURE_AD"},
    {"title": "Residential Listing Agreement - RLA", "forms": "Listing Documents", "req": true, "code": "L_RESIDENTIAL_LISTING_AGREEMEN"},
    {"title": "Multiple Listing Service Addendum - MLSA", "forms": "Listing Documents", "req": true, "code": "L_MULTIPLE_LISTING_SERVICE_ADD"},
    {"title": "Brokers Compensation Advisory - BCA", "forms": "Listing Documents", "req": true, "code": "L_BROKERS_COMPENSATION_ADVISOR"},
    {"title": "Possible Representation of more than 1 B/S - PRBS", "forms": "Listing Documents", "req": true, "code": "L_POSSIBLE_REPRESENTATION_OF_M"},
    {"title": "Fair Housing and Discrimination Advisory - FHDA", "forms": "Listing Documents", "req": true, "code": "L_FAIR_HOUSING_AND_DISCRIMINAT"},
    {"title": "Sellers Advisory - SA", "forms": "Listing Documents", "req": true, "code": "L_SELLERS_ADVISORY_SA"},
    {"title": "California Consumer Privacy Act Advisory - CCPA", "forms": "Listing Documents", "req": true, "code": "L_CALIFORNIA_CONSUMER_PRIVACY_"},
    {"title": "Transaction Coordinator Advisory - TCA", "forms": "Listing Documents", "req": true, "code": "L_TRANSACTION_COORDINATOR_TCA"},
    {"title": "Artificial Intelligence Advisory - AIA", "forms": "Listing Documents", "req": true, "code": "L_ARTIFICIAL_INTELLIGENCE_AIA"},
    {"title": "SELM / Coming Soon", "forms": "Listing Documents · optional", "code": "L_SELM_COMING_SOON"},
    {"title": "Modification of Terms (Seller) - MTLA", "forms": "Listing Documents · optional", "code": "L_MODIFICATION_OF_TERMS_SELLER"},
    {"title": "MLS Print out (Active)", "forms": "Listing Documents", "req": true, "code": "L_MLS_PRINT_OUT_ACTIVE"},
    {"title": "Misc", "forms": "Rename to what you uploaded", "code": "L_MISC1", "misc": true},
    {"title": "Misc", "forms": "Rename to what you uploaded", "code": "L_MISC2", "misc": true},
    {"title": "Rejected Offers - Complete Offer (& sup docs)", "forms": "Listing Documents · optional", "code": "L_REJECTED_OFFERS_COMPLETE_OFF"},
    {"title": "Email to BA Rejecting Offer and pg 16 of RPA", "forms": "Listing Documents · optional", "code": "L_EMAIL_TO_BA_REJECTING_OFFER_"},
    {"title": "Cancellation of Listing", "forms": "Required to request cancellation", "code": "CANCEL_LISTING", "cancel": true}
  ],
  // Purchase items unlocked when a listing converts to a purchase (seller side): the 'Transaction' part of the same C.A.R. listing checklist (items 22-88).
  purchase_seller: [
    {"title": "Property Profile", "forms": "Sales Documentation", "req": true, "code": "P_PROPERTY_PROFILE"},
    {"title": "Agency Disclosure - AD for Buyers Agent", "forms": "Sales Documentation", "req": true, "code": "P_AGENCY_DISCLOSURE_AD_FOR_BUY"},
    {"title": "Residential Purchase Agreement - RPA 07/24", "forms": "Sales Documentation", "req": true, "code": "P_RESIDENTIAL_PURCHASE_AGREEME"},
    {"title": "Buyers Investigation Advisory - BIA", "forms": "Sales Documentation", "req": true, "code": "P_BUYERS_INVESTIGATION_ADVISOR"},
    {"title": "Possible Representation of more than 1 B/S - PRBS", "forms": "Sales Documentation", "req": true, "code": "P_POSSIBLE_REPRESENTATION_OF_M"},
    {"title": "Fair Housing and Discrimination Advisory - FHDA", "forms": "Sales Documentation", "req": true, "code": "P_FAIR_HOUSING_AND_DISCRIMINAT"},
    {"title": "Buyers Homeowners Insurance Advisory - BHIA", "forms": "Sales Documentation", "req": true, "code": "P_BUYERS_HOMEOWNERS_INSURANCE_"},
    {"title": "Wire Fraud Advisory -WFA - Signed by All Parties", "forms": "Sales Documentation", "req": true, "code": "P_WIRE_FRAUD_ADVISORY_WFA_SIGN"},
    {"title": "California Consumer Privacy Act Advisory - CCPA", "forms": "Sales Documentation", "req": true, "code": "P_CALIFORNIA_CONSUMER_PRIVACY_"},
    {"title": "FHA/VA Notice & Addendum", "forms": "Sales Documentation · optional", "code": "P_FHA_VA_NOTICE_ADDENDUM"},
    {"title": "Manufactured Home Addendum", "forms": "Sales Documentation", "req": true, "code": "P_MANUFACTURED_HOME_ADDENDUM"},
    {"title": "Counter Offers", "forms": "Sales Documentation · optional", "code": "P_COUNTER_OFFERS"},
    {"title": "Addendums", "forms": "Sales Documentation · optional", "code": "P_ADDENDUMS"},
    {"title": "Cancellation of Contract & Release of Deposit", "forms": "Required to request cancellation", "code": "CANCEL_CONTRACT", "cancel": true},
    {"title": "Escrow Acknowledgment of RPA - Page 17", "forms": "Escrow Documentation", "req": true, "code": "P_ESCROW_ACKNOWLEDGMENT_OF_RPA"},
    {"title": "Escrow Receipt of Earnest Money Deposit - EMD", "forms": "Escrow Documentation", "req": true, "code": "P_ESCROW_RECEIPT_OF_EARNEST_MO"},
    {"title": "Escrow Instructions", "forms": "Escrow Documentation", "req": true, "code": "P_ESCROW_INSTRUCTIONS"},
    {"title": "Escrow Amendments", "forms": "Escrow Documentation · optional", "code": "P_ESCROW_AMENDMENTS"},
    {"title": "Commission Instructions sign by Client and Broker", "forms": "Escrow Documentation", "req": true, "code": "P_COMMISSION_INSTRUCTIONS_SIGN"},
    {"title": "Statement of Affiliated Services -InHouse Escrow", "forms": "Escrow Documentation · optional", "code": "P_STATEMENT_OF_AFFILIATED_SERV"},
    {"title": "Affidvt of NonForeign- AS/Sellers FIRPTA 1 or QA 1", "forms": "Escrow Documentation", "req": true, "code": "P_AFFIDVT_OF_NONFOREIGN_AS_SEL"},
    {"title": "Transfer Disclosure Statement - TDS or MHTDS", "forms": "Disclosures", "req": true, "code": "P_REAL_ESTATE_TRANSFER_DISCLOS"},
    {"title": "Seller Property Questionnaire or ESD - SPQ", "forms": "Disclosures", "req": true, "code": "P_SELLER_PROPERTY_QUESTIONNAIR"},
    {"title": "Agent Visual Inspection Disc. - ENESMA Realty Agent", "forms": "Disclosures", "req": true, "code": "P_AGENT_VISUAL_INSPECTION_DISC"},
    {"title": "Agent Visual Inspection Disc. - Coop Agent", "forms": "Disclosures", "req": true, "code": "P_AGENT_VISUAL_INSPECTION_DISCX"},
    {"title": "Statewide Buyer and Seller Advisory - SBSA", "forms": "Disclosures", "req": true, "code": "P_STATEWIDE_BUYER_AND_SELLER_A"},
    {"title": "Market Conditions Advisory - MCA", "forms": "Disclosures", "req": true, "code": "P_MARKET_CONDITIONS_ADVISORY_M"},
    {"title": "Water Conserving Fixtures/Carbon Monoxide- WCMD", "forms": "Disclosures", "req": true, "code": "P_WATER_CONSERVING_FIXTURES_CA"},
    {"title": "Square Footage and Lot Size Advisory - SFLS", "forms": "Disclosures", "req": true, "code": "P_SQUARE_FOOTAGE_AND_LOT_SIZE_"},
    {"title": "Environmental Hazards/Lead/Mold Booklet Receipt", "forms": "Disclosures", "req": true, "code": "P_ENVIRONMENTAL_HAZARDS_LEAD_M"},
    {"title": "Wildfire Disaster Advisory - If Area w Prior Fires", "forms": "Disclosures", "req": true, "code": "P_WILDFIRE_DISASTER_ADVISORY_I"},
    {"title": "Fire Hardening and Defensible Space Advisory -FHDS", "forms": "Disclosures", "req": true, "code": "P_FIRE_HARDENING_AND_DEFENSIBL"},
    {"title": "Receipt For Reports - RFR or Receipt of Docs", "forms": "Disclosures · optional", "code": "P_RECEIPT_FOR_REPORTS_RFR_OR_R"},
    {"title": "Home Warranty or Waiver", "forms": "Disclosures", "req": true, "code": "P_HOME_WARRANTY_OR_WAIVER"},
    {"title": "Notice of Your Supplemental Prop Tax Bill - SPT", "forms": "Disclosures", "req": true, "code": "P_NOTICE_OF_YOUR_SUPPLEMENTAL_"},
    {"title": "For Your Protection Get a Home Inspection - HID (For FHA/VA)", "forms": "Disclosures · optional", "code": "P_FOR_YOUR_PROTECTION_GET_A_HO"},
    {"title": "Lead-Base Paint Hazards Disclosure- Before 1978", "forms": "Disclosures · optional", "code": "P_LEAD_BASE_PAINT_HAZARDS_DISC"},
    {"title": "Water Heater and Smoke Detector - WHS If No TDS", "forms": "Disclosures · optional", "code": "P_WATER_HEATER_AND_SMOKE_DETEC"},
    {"title": "Earthquake Hazards Report Signed by All Pre-1960", "forms": "Disclosures · optional", "code": "P_EARTHQUAKE_HAZARDS_REPORT_SI"},
    {"title": "Notice to Perform / Demand to Close Escrow -NBP,NSP,DCE", "forms": "Disclosures · optional", "code": "P_NOTICE_TO_PERFORM_DEMAND_TO_"},
    {"title": "Request For Repairs & Response (RR & RRRR)", "forms": "Disclosures · optional", "code": "P_REQUEST_FOR_REPAIRS_RESPONSE"},
    {"title": "Contingency Removals - CR", "forms": "Disclosures · optional", "code": "P_CONTINGENCY_REMOVALS_CR"},
    {"title": "Solar Advisory and Questionnaire", "forms": "Disclosures · optional", "code": "P_SOLAR_ADVISORY_AND_QUESTIONN"},
    {"title": "Extension of Time- ETA", "forms": "Disclosures · optional", "code": "P_EXTENSION_OF_TIME_ETA"},
    {"title": "Seller to Remain in Possession - SIP", "forms": "Disclosures · optional", "code": "P_SELLER_TO_REMAIN_IN_POSSESSI"},
    {"title": "Misc", "forms": "Rename to what you uploaded", "code": "P_MISC1", "misc": true},
    {"title": "Misc", "forms": "Rename to what you uploaded", "code": "P_MISC2", "misc": true},
    {"title": "Misc", "forms": "Rename to what you uploaded", "code": "P_MISC3", "misc": true},
    {"title": "Misc", "forms": "Rename to what you uploaded", "code": "P_MISC4", "misc": true},
    {"title": "Preliminary Title Report", "forms": "Reports and Invoices", "req": true, "code": "P_PRELIMINARY_TITLE_REPORT"},
    {"title": "Preliminary Title Report - Approval by Buyer", "forms": "Reports and Invoices", "req": true, "code": "P_PRELIMINARY_TITLE_REPORT_APP"},
    {"title": "Termite Report or BIW", "forms": "Reports and Invoices", "req": true, "code": "P_TERMITE_REPORT_OR_BIW"},
    {"title": "Termite Report Clearance signed by Buyer", "forms": "Reports and Invoices", "req": true, "code": "P_TERMITE_REPORT_CLEARANCE_SIG"},
    {"title": "Property Inspection Report or BIW", "forms": "Reports and Invoices", "req": true, "code": "P_PROPERTY_INSPECTION_REPORT_O"},
    {"title": "NHD Report", "forms": "Reports and Invoices", "req": true, "code": "P_NHD_REPORT"},
    {"title": "NHD Receipt Signed by ALL parties", "forms": "Reports and Invoices", "req": true, "code": "P_NHD_RECEIPT_SIGNED_BY_ALL_PA"},
    {"title": "Appraisal Report", "forms": "Reports and Invoices · optional", "code": "P_APPRAISAL_REPORT"},
    {"title": "CCRS & HOA Signed Receipt", "forms": "Reports and Invoices · optional", "code": "P_CCRS_HOA_SIGNED_RECEIPT"},
    {"title": "Additional Reports", "forms": "Reports and Invoices · optional", "code": "P_ADDITIONAL_REPORTS"},
    {"title": "Invoices", "forms": "Reports and Invoices · optional", "code": "P_INVOICES"},
    {"title": "Referral Fee Agreement -RFA", "forms": "Reports and Invoices · optional", "code": "P_REFERRAL_FEE_AGREEMENT_RFA"},
    {"title": "CDA - Commission Disbursement Authorization", "forms": "Reports and Invoices · optional", "code": "P_CDA_COMMISSION_DISBURSEMENT_"},
    {"title": "Verification of Property Condition - VP", "forms": "Closing Documents", "req": true, "code": "P_VERIFICATION_OF_PROPERTY_CON"},
    {"title": "Closing Statement", "forms": "Closing Documents", "req": true, "code": "P_CLOSING_STATEMENT"},
    {"title": "Conversation Log - ex. Emails, Text Messages", "forms": "Closing Documents", "req": true, "code": "P_CONVERSATION_LOG_EX_EMAILS_T"},
    {"title": "Copy of Commission Check", "forms": "Closing Documents", "req": true, "code": "P_COPY_OF_COMMISSION_CHECK"},
    {"title": "MLS Sold Printout", "forms": "Closing Documents", "req": true, "code": "P_MLS_SOLD_PRINTOUT"}
  ],
  // C.A.R. 'Residential Sales 1-4 Units' checklist (buyer side, items 1-70).
  purchase_buyer: [
    {"title": "Buyer Representation Broker Compensation - BRBC", "forms": "Buyer Representation", "req": true, "code": "P_BUYER_REPRESENTATION_BROKER_"},
    {"title": "Buyer Fin/Pers Info and/or Prefs - BFPI/BIPP", "forms": "Buyer Representation · optional", "code": "P_BUYER_FIN_PERS_INFO_AND_OR_P"},
    {"title": "Modification of Terms (Buyer) - MTBR", "forms": "Buyer Representation · optional", "code": "P_MODIFICATION_OF_TERMS_BUYER_"},
    {"title": "Property Profile", "forms": "Sales Documentation", "req": true, "code": "P_PROPERTY_PROFILE"},
    {"title": "MLS Active/Pending", "forms": "Sales Documentation", "req": true, "code": "P_MLS_ACTIVE_PENDING"},
    {"title": "Agency Disclosure - AD for Buyers Agent", "forms": "Sales Documentation", "req": true, "code": "P_AGENCY_DISCLOSURE_AD_FOR_BUY"},
    {"title": "Residential Purchase Agreement - RPA 07/24", "forms": "Sales Documentation", "req": true, "code": "P_RESIDENTIAL_PURCHASE_AGREEME"},
    {"title": "Buyers Investigation Advisory - BIA", "forms": "Sales Documentation", "req": true, "code": "P_BUYERS_INVESTIGATION_ADVISOR"},
    {"title": "Possible Representation of more than 1 B/S - PRBS", "forms": "Sales Documentation", "req": true, "code": "P_POSSIBLE_REPRESENTATION_OF_M"},
    {"title": "Fair Housing and Discrimination Advisory - FHDA", "forms": "Sales Documentation", "req": true, "code": "P_FAIR_HOUSING_AND_DISCRIMINAT"},
    {"title": "Buyers Homeowners Insurance Advisory - BHIA", "forms": "Sales Documentation", "req": true, "code": "P_BUYERS_HOMEOWNERS_INSURANCE_"},
    {"title": "Wire Fraud Advisory -WFA - Signed by All Parties", "forms": "Sales Documentation", "req": true, "code": "P_WIRE_FRAUD_ADVISORY_WFA_SIGN"},
    {"title": "California Consumer Privacy Act Advisory - CCPA", "forms": "Sales Documentation", "req": true, "code": "P_CALIFORNIA_CONSUMER_PRIVACY_"},
    {"title": "FHA/VA Notice & Addendum", "forms": "Sales Documentation · optional", "code": "P_FHA_VA_NOTICE_ADDENDUM"},
    {"title": "Manufactured Home Addendum", "forms": "Sales Documentation", "req": true, "code": "P_MANUFACTURED_HOME_ADDENDUM"},
    {"title": "Counter Offers", "forms": "Sales Documentation · optional", "code": "P_COUNTER_OFFERS"},
    {"title": "Addendums", "forms": "Sales Documentation · optional", "code": "P_ADDENDUMS"},
    {"title": "Cancellation of Contract & Release of Deposit", "forms": "Required to request cancellation", "code": "CANCEL_CONTRACT", "cancel": true},
    {"title": "Escrow Acknowledgment of RPA - Page 17", "forms": "Escrow Documentation", "req": true, "code": "P_ESCROW_ACKNOWLEDGMENT_OF_RPA"},
    {"title": "Escrow Receipt of Earnest Money Deposit - EMD", "forms": "Escrow Documentation", "req": true, "code": "P_ESCROW_RECEIPT_OF_EARNEST_MO"},
    {"title": "Escrow Instructions", "forms": "Escrow Documentation", "req": true, "code": "P_ESCROW_INSTRUCTIONS"},
    {"title": "Escrow Amendments", "forms": "Escrow Documentation · optional", "code": "P_ESCROW_AMENDMENTS"},
    {"title": "Commission Instructions sign by Client and Broker", "forms": "Escrow Documentation", "req": true, "code": "P_COMMISSION_INSTRUCTIONS_SIGN"},
    {"title": "Statement of Affiliated Services -InHouse Escrow", "forms": "Escrow Documentation · optional", "code": "P_STATEMENT_OF_AFFILIATED_SERV"},
    {"title": "Affidvt of NonForeign- AS/Sellers FIRPTA 1 or QA 1", "forms": "Escrow Documentation", "req": true, "code": "P_AFFIDVT_OF_NONFOREIGN_AS_SEL"},
    {"title": "Transfer Disclosure Statement - TDS or MHTDS", "forms": "Disclosures", "req": true, "code": "P_REAL_ESTATE_TRANSFER_DISCLOS"},
    {"title": "Seller Property Questionnaire or ESD - SPQ", "forms": "Disclosures", "req": true, "code": "P_SELLER_PROPERTY_QUESTIONNAIR"},
    {"title": "Agent Visual Inspection Disc. - ENESMA Realty Agent", "forms": "Disclosures", "req": true, "code": "P_AGENT_VISUAL_INSPECTION_DISC"},
    {"title": "Agent Visual Inspection Disc. - Coop Agent", "forms": "Disclosures", "req": true, "code": "P_AGENT_VISUAL_INSPECTION_DISCX"},
    {"title": "Statewide Buyer and Seller Advisory - SBSA", "forms": "Disclosures", "req": true, "code": "P_STATEWIDE_BUYER_AND_SELLER_A"},
    {"title": "Market Conditions Advisory - MCA", "forms": "Disclosures", "req": true, "code": "P_MARKET_CONDITIONS_ADVISORY_M"},
    {"title": "Water Conserving Fixtures/Carbon Monoxide- WCMD", "forms": "Disclosures", "req": true, "code": "P_WATER_CONSERVING_FIXTURES_CA"},
    {"title": "Square Footage and Lot Size Advisory - SFLS", "forms": "Disclosures", "req": true, "code": "P_SQUARE_FOOTAGE_AND_LOT_SIZE_"},
    {"title": "Environmental Hazards/Lead/Mold Booklet Receipt", "forms": "Disclosures", "req": true, "code": "P_ENVIRONMENTAL_HAZARDS_LEAD_M"},
    {"title": "Wildfire Disaster Advisory - If Area w Prior Fires", "forms": "Disclosures", "req": true, "code": "P_WILDFIRE_DISASTER_ADVISORY_I"},
    {"title": "Fire Hardening and Defensible Space Advisory -FHDS", "forms": "Disclosures", "req": true, "code": "P_FIRE_HARDENING_AND_DEFENSIBL"},
    {"title": "Receipt For Reports - RFR or Receipt of Docs", "forms": "Disclosures · optional", "code": "P_RECEIPT_FOR_REPORTS_RFR_OR_R"},
    {"title": "Home Warranty or Waiver", "forms": "Disclosures", "req": true, "code": "P_HOME_WARRANTY_OR_WAIVER"},
    {"title": "Notice of Your Supplemental Prop Tax Bill - SPT", "forms": "Disclosures", "req": true, "code": "P_NOTICE_OF_YOUR_SUPPLEMENTAL_"},
    {"title": "For Your Protection Get a Home Inspection - HID (For FHA/VA)", "forms": "Disclosures · optional", "code": "P_FOR_YOUR_PROTECTION_GET_A_HO"},
    {"title": "Lead-Base Paint Hazards Disclosure- Before 1978", "forms": "Disclosures · optional", "code": "P_LEAD_BASE_PAINT_HAZARDS_DISC"},
    {"title": "Water Heater and Smoke Detector - WHS If No TDS", "forms": "Disclosures · optional", "code": "P_WATER_HEATER_AND_SMOKE_DETEC"},
    {"title": "Earthquake Hazards Report Signed by All Pre-1960", "forms": "Disclosures · optional", "code": "P_EARTHQUAKE_HAZARDS_REPORT_SI"},
    {"title": "Notice to Perform / Demand to Close Escrow -NBP,NSP,DCE", "forms": "Disclosures · optional", "code": "P_NOTICE_TO_PERFORM_DEMAND_TO_"},
    {"title": "Request For Repairs & Response (RR & RRRR)", "forms": "Disclosures · optional", "code": "P_REQUEST_FOR_REPAIRS_RESPONSE"},
    {"title": "Contingency Removals - CR", "forms": "Disclosures · optional", "code": "P_CONTINGENCY_REMOVALS_CR"},
    {"title": "Solar Advisory and Questionnaire", "forms": "Disclosures · optional", "code": "P_SOLAR_ADVISORY_AND_QUESTIONN"},
    {"title": "Extension of Time- ETA", "forms": "Disclosures · optional", "code": "P_EXTENSION_OF_TIME_ETA"},
    {"title": "Seller to Remain in Possession - SIP", "forms": "Disclosures · optional", "code": "P_SELLER_TO_REMAIN_IN_POSSESSI"},
    {"title": "Misc", "forms": "Rename to what you uploaded", "code": "P_MISC1", "misc": true},
    {"title": "Misc", "forms": "Rename to what you uploaded", "code": "P_MISC2", "misc": true},
    {"title": "Misc", "forms": "Rename to what you uploaded", "code": "P_MISC3", "misc": true},
    {"title": "Misc", "forms": "Rename to what you uploaded", "code": "P_MISC4", "misc": true},
    {"title": "Preliminary Title Report", "forms": "Reports and Invoices", "req": true, "code": "P_PRELIMINARY_TITLE_REPORT"},
    {"title": "Preliminary Title Report - Approval by Buyer", "forms": "Reports and Invoices", "req": true, "code": "P_PRELIMINARY_TITLE_REPORT_APP"},
    {"title": "Termite Report or BIW", "forms": "Reports and Invoices", "req": true, "code": "P_TERMITE_REPORT_OR_BIW"},
    {"title": "Termite Report Clearance signed by Buyer", "forms": "Reports and Invoices", "req": true, "code": "P_TERMITE_REPORT_CLEARANCE_SIG"},
    {"title": "Property Inspection Report or BIW", "forms": "Reports and Invoices", "req": true, "code": "P_PROPERTY_INSPECTION_REPORT_O"},
    {"title": "NHD Report", "forms": "Reports and Invoices", "req": true, "code": "P_NHD_REPORT"},
    {"title": "NHD Receipt Signed by ALL parties", "forms": "Reports and Invoices", "req": true, "code": "P_NHD_RECEIPT_SIGNED_BY_ALL_PA"},
    {"title": "Appraisal Report", "forms": "Reports and Invoices · optional", "code": "P_APPRAISAL_REPORT"},
    {"title": "CCRS & HOA Signed Receipt", "forms": "Reports and Invoices · optional", "code": "P_CCRS_HOA_SIGNED_RECEIPT"},
    {"title": "Additional Reports", "forms": "Reports and Invoices · optional", "code": "P_ADDITIONAL_REPORTS"},
    {"title": "Invoices", "forms": "Reports and Invoices · optional", "code": "P_INVOICES"},
    {"title": "Referral Fee Agreement -RFA", "forms": "Reports and Invoices · optional", "code": "P_REFERRAL_FEE_AGREEMENT_RFA"},
    {"title": "CDA - Commission Disbursement Authorization", "forms": "Reports and Invoices · optional", "code": "P_CDA_COMMISSION_DISBURSEMENT_"},
    {"title": "Verification of Property Condition - VP", "forms": "Closing Documents", "req": true, "code": "P_VERIFICATION_OF_PROPERTY_CON"},
    {"title": "Closing Statement", "forms": "Closing Documents", "req": true, "code": "P_CLOSING_STATEMENT"},
    {"title": "Conversation Log - ex. Emails, Text Messages", "forms": "Closing Documents", "req": true, "code": "P_CONVERSATION_LOG_EX_EMAILS_T"},
    {"title": "Copy of Commission Check", "forms": "Closing Documents", "req": true, "code": "P_COPY_OF_COMMISSION_CHECK"},
    {"title": "MLS Sold Printout", "forms": "Closing Documents", "req": true, "code": "P_MLS_SOLD_PRINTOUT"}
  ],
  lease_listing: [
    { code: 'LISTING', title: 'Listing', forms: 'LL · Lease Listing Agreement', req: true },
    { code: 'AD_L', title: 'Disclosure Regarding Real Estate Agency Relationship', forms: 'AD', req: true },
    { code: 'FHDA_L', title: 'Fair Housing & Discrimination Advisory', forms: 'FHDA', req: true },
    { code: 'WFA_L', title: 'Wire Fraud and Electronic Funds Transfer Advisory', forms: 'WFA', req: true },
    { code: 'FLD_L', title: 'Lead-Based Paint Disclosure (pre-1978 homes)', forms: 'FLD', req: false },
    { code: 'MISC_L1', title: 'Misc', forms: 'Rename to what you uploaded', req: false, misc: true },
    { code: 'MISC_L2', title: 'Misc', forms: 'Rename to what you uploaded', req: false, misc: true },
    { code: 'CANCEL_LISTING', title: 'Cancellation of Listing', forms: 'CL · Required to request cancellation', req: false, cancel: true }
  ],
  // Added when a lease listing converts to a lease (tenant found), or used for a lease we start on the landlord side.
  lease_landlord: [
    { code: 'LR', title: 'Residential Lease or Month-to-Month Rental Agreement', forms: 'LR', req: true },
    { code: 'LRA', title: 'Application to Rent & Screening', forms: 'LRA', req: true },
    { code: 'MIMO', title: 'Move In / Move Out Inspection', forms: 'MIMO', req: true },
    { code: 'BBD', title: 'Bed Bug Disclosure', forms: 'BBD', req: true },
    { code: 'LEASE_ADD', title: 'Lease Addenda', forms: 'ADM · Pet, parking or HOA addenda', req: false },
    { code: 'DEPOSIT', title: 'Security Deposit / Move-In Funds Receipt', forms: 'Receipt', req: true },
    { code: 'CDA', title: 'Commission Instructions', forms: 'CDA', req: true },
    { code: 'MISC_P1', title: 'Misc', forms: 'Rename to what you uploaded', req: false, misc: true },
    { code: 'MISC_P2', title: 'Misc', forms: 'Rename to what you uploaded', req: false, misc: true },
    { code: 'CANCEL_CONTRACT', title: 'Cancellation of Contract', forms: 'CC · Required to request cancellation', req: false, cancel: true }
  ],
  // Lease where we represent the tenant.
  lease_tenant: [
    { code: 'AD_B', title: 'Disclosure Regarding Real Estate Agency Relationship', forms: 'AD', req: true },
    { code: 'FHDA_B', title: 'Fair Housing & Discrimination Advisory', forms: 'FHDA', req: true },
    { code: 'WFA_B', title: 'Wire Fraud and Electronic Funds Transfer Advisory', forms: 'WFA', req: true },
    { code: 'LRA', title: 'Application to Rent & Screening', forms: 'LRA', req: true },
    { code: 'LR', title: 'Residential Lease or Month-to-Month Rental Agreement', forms: 'LR', req: true },
    { code: 'MIMO', title: 'Move In / Move Out Inspection', forms: 'MIMO', req: true },
    { code: 'BBD', title: 'Bed Bug Disclosure', forms: 'BBD', req: true },
    { code: 'FLD_B', title: 'Lead-Based Paint Disclosure (pre-1978 homes)', forms: 'FLD', req: false },
    { code: 'CDA', title: 'Commission Instructions', forms: 'CDA', req: true },
    { code: 'MISC_P1', title: 'Misc', forms: 'Rename to what you uploaded', req: false, misc: true },
    { code: 'MISC_P2', title: 'Misc', forms: 'Rename to what you uploaded', req: false, misc: true },
    { code: 'CANCEL_CONTRACT', title: 'Cancellation of Contract', forms: 'CC · Required to request cancellation', req: false, cancel: true }
  ],
  referral: [
    { code: 'RFA', title: 'Referral Agreement', forms: 'RFA · Signed by both brokers', req: true },
    { code: 'REF_CLIENT', title: 'Client Contact / Introduction Confirmation', forms: 'Email or signed intro', req: false },
    { code: 'REF_CLOSE', title: 'Proof of Close', forms: 'Closing statement or receiving broker confirmation', req: true },
    { code: 'CDA', title: 'Commission Instructions / Referral Fee Invoice', forms: 'CDA · Invoice', req: true },
    { code: 'MISC_P1', title: 'Misc', forms: 'Rename to what you uploaded', req: false, misc: true },
    { code: 'CANCEL_CONTRACT', title: 'Cancellation of Referral', forms: 'Written cancellation · Required to request cancellation', req: false, cancel: true }
  ]
};

/** Which template groups apply for a type/side. Order matters: first group's items come first. */
function checklistGroups_(type, side) {
  if (type === 'listing') return ['listing'];
  if (type === 'purchase') {
    if (side === 'seller') return ['listing', 'purchase_seller'];
    if (side === 'both') return ['listing', 'purchase_buyer'];
    return ['purchase_buyer'];
  }
  if (type === 'lease_listing') return ['lease_listing'];
  if (type === 'lease') {
    if (side === 'landlord') return ['lease_listing', 'lease_landlord'];
    if (side === 'both') return ['lease_listing', 'lease_tenant'];
    return ['lease_tenant'];
  }
  if (type === 'referral') return ['referral'];
  throw new Error('Unknown transaction type');
}

/** Flattened template list for a type/side, de-duplicated by code; a later CANCEL_CONTRACT replaces CANCEL_LISTING. */
function checklistTemplate_(type, side) {
  installParkChecklistHook_();
  var groups = checklistGroups_(type, side), out = [], seen = {}, hasListing = groups.indexOf('listing') >= 0;
  groups.forEach(function (g) {
    CHECKLISTS[g].forEach(function (it) {
      if (seen[it.code]) return;
      if (hasListing && (it.code === 'P_PROPERTY_PROFILE' || it.code === 'P_MLS_ACTIVE_PENDING')) return;
      seen[it.code] = true;
      var copy = {}; for (var k in it) copy[k] = it[k];
      copy.phase = g;
      out.push(copy);
    });
  });
  // Cancellation items always go at the very end of the checklist
  return out.filter(function (x) { return !x.cancel; }).concat(out.filter(function (x) { return x.cancel; }));
}

var MH_PARK_TYPE = 'Manufactured Home (in a park)';
var MH_PARK_OPTIONAL = {
  P_NOTICE_OF_YOUR_SUPPLEMENTAL_: 1,
  P_AFFIDVT_OF_NONFOREIGN_AS_SEL: 1,
  P_MANUFACTURED_HOME_ADDENDUM: 1
};
function txnIntake_(t) {
  var i = t && t.intake;
  if (!i) return {};
  if (typeof i === 'string') { try { return JSON.parse(i); } catch (e) { return {}; } }
  return i;
}
function isMhPark_(t) {
  return String(txnIntake_(t).propertyType || (t && t.propertyType) || '').trim() === MH_PARK_TYPE;
}
function parkReq_(t, code, req) {
  if (isMhPark_(t) && MH_PARK_OPTIONAL[code]) return false;
  return !!req;
}
function itemReqValue_(v) {
  return v === true || v === 'TRUE' || v === 'true' || v === 1 || v === '1';
}
function txnItems_(t) {
  if (!t) return [];
  if (typeof itemsOf_ === 'function') return itemsOf_(t.id) || [];
  if (typeof itemsOf === 'function') return itemsOf(t.id) || [];
  if (typeof itemsForTxn_ === 'function') return itemsForTxn_(t.id) || [];
  if (typeof all_ === 'function') {
    try { return (all_('Items') || []).filter(function (i) { return i.txnId === t.id; }); } catch (e) {}
  }
  return [];
}
function saveItemReq_(item, req) {
  item.req = req;
  if (typeof update_ === 'function') {
    try { update_('Items', item, { req: req }); } catch (e) {}
  }
}
function applyParkNotRequired_(t) {
  if (!t) return;
  var park = isMhPark_(t);
  txnItems_(t).forEach(function (i) {
    if (!MH_PARK_OPTIONAL[i.code]) return;
    if (park) saveItemReq_(i, false);
  });
}
function installParkChecklistHook_() {
  if (typeof addItems_ !== 'function' || addItems_.__mhPark) return;
  var orig = addItems_;
  var wrapped = function (t) {
    var added = orig.apply(this, arguments);
    applyParkNotRequired_(t);
    return added;
  };
  wrapped.__mhPark = true;
  addItems_ = wrapped;
}
installParkChecklistHook_();
