/* Transaction Center demo backend: in-memory sample data, nothing leaves the browser. Mirrors Code.gs response shapes. */
(function () {
'use strict';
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
    {"title": "SELM / Coming Soon", "forms": "Listing Documents · Optional", "code": "L_SELM_COMING_SOON"},
    {"title": "Modification of Terms (Seller) - MTLA", "forms": "Listing Documents · Optional", "code": "L_MODIFICATION_OF_TERMS_SELLER"},
    {"title": "MLS Print out (Active)", "forms": "Listing Documents", "req": true, "code": "L_MLS_PRINT_OUT_ACTIVE"},
    {"title": "Misc", "forms": "Rename to what you uploaded", "code": "L_MISC1", "misc": true},
    {"title": "Misc", "forms": "Rename to what you uploaded", "code": "L_MISC2", "misc": true},
    {"title": "Rejected Offers - Complete Offer (& sup docs)", "forms": "Listing Documents · Optional", "code": "L_REJECTED_OFFERS_COMPLETE_OFF"},
    {"title": "Email to BA Rejecting Offer and pg 16 of RPA", "forms": "Listing Documents · Optional", "code": "L_EMAIL_TO_BA_REJECTING_OFFER_"},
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
    {"title": "FHA/VA Notice & Addendum", "forms": "Sales Documentation · Optional", "code": "P_FHA_VA_NOTICE_ADDENDUM"},
    {"title": "Manufactured Home Addendum", "forms": "Sales Documentation", "req": true, "code": "P_MANUFACTURED_HOME_ADDENDUM"},
    {"title": "Counter Offers", "forms": "Sales Documentation · Optional", "code": "P_COUNTER_OFFERS"},
    {"title": "Addendums", "forms": "Sales Documentation · Optional", "code": "P_ADDENDUMS"},
    {"title": "Cancellation of Contract & Release of Deposit", "forms": "Required to request cancellation", "code": "CANCEL_CONTRACT", "cancel": true},
    {"title": "Escrow Acknowledgment of RPA - Page 17", "forms": "Escrow Documentation", "req": true, "code": "P_ESCROW_ACKNOWLEDGMENT_OF_RPA"},
    {"title": "Escrow Receipt of Earnest Money Deposit - EMD", "forms": "Escrow Documentation", "req": true, "code": "P_ESCROW_RECEIPT_OF_EARNEST_MO"},
    {"title": "Escrow Instructions", "forms": "Escrow Documentation", "req": true, "code": "P_ESCROW_INSTRUCTIONS"},
    {"title": "Escrow Amendments", "forms": "Escrow Documentation · Optional", "code": "P_ESCROW_AMENDMENTS"},
    {"title": "Commission Instructions sign by Client and Broker", "forms": "Escrow Documentation", "req": true, "code": "P_COMMISSION_INSTRUCTIONS_SIGN"},
    {"title": "Statement of Affiliated Services -InHouse Escrow", "forms": "Escrow Documentation · Optional", "code": "P_STATEMENT_OF_AFFILIATED_SERV"},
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
    {"title": "Receipt For Reports - RFR or Receipt of Docs", "forms": "Disclosures · Optional", "code": "P_RECEIPT_FOR_REPORTS_RFR_OR_R"},
    {"title": "Home Warranty or Waiver", "forms": "Disclosures", "req": true, "code": "P_HOME_WARRANTY_OR_WAIVER"},
    {"title": "Notice of Your Supplemental Prop Tax Bill - SPT", "forms": "Disclosures", "req": true, "code": "P_NOTICE_OF_YOUR_SUPPLEMENTAL_"},
    {"title": "For Your Protection Get a Home Inspection - HID (For FHA/VA)", "forms": "Disclosures · Optional", "code": "P_FOR_YOUR_PROTECTION_GET_A_HO"},
    {"title": "Lead-Base Paint Hazards Disclosure- Before 1978", "forms": "Disclosures · Optional", "code": "P_LEAD_BASE_PAINT_HAZARDS_DISC"},
    {"title": "Water Heater and Smoke Detector - WHS If No TDS", "forms": "Disclosures · Optional", "code": "P_WATER_HEATER_AND_SMOKE_DETEC"},
    {"title": "Earthquake Hazards Report Signed by All Pre-1960", "forms": "Disclosures · Optional", "code": "P_EARTHQUAKE_HAZARDS_REPORT_SI"},
    {"title": "Notice to Perform / Demand to Close Escrow -NBP,NSP,DCE", "forms": "Disclosures · Optional", "code": "P_NOTICE_TO_PERFORM_DEMAND_TO_"},
    {"title": "Request For Repairs & Response (RR & RRRR)", "forms": "Disclosures · Optional", "code": "P_REQUEST_FOR_REPAIRS_RESPONSE"},
    {"title": "Contingency Removals - CR", "forms": "Disclosures · Optional", "code": "P_CONTINGENCY_REMOVALS_CR"},
    {"title": "Solar Advisory and Questionnaire", "forms": "Disclosures · Optional", "code": "P_SOLAR_ADVISORY_AND_QUESTIONN"},
    {"title": "Extension of Time- ETA", "forms": "Disclosures · Optional", "code": "P_EXTENSION_OF_TIME_ETA"},
    {"title": "Seller to Remain in Possession - SIP", "forms": "Disclosures · Optional", "code": "P_SELLER_TO_REMAIN_IN_POSSESSI"},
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
    {"title": "Appraisal Report", "forms": "Reports and Invoices · Optional", "code": "P_APPRAISAL_REPORT"},
    {"title": "CCRS & HOA Signed Receipt", "forms": "Reports and Invoices · Optional", "code": "P_CCRS_HOA_SIGNED_RECEIPT"},
    {"title": "Additional Reports", "forms": "Reports and Invoices · Optional", "code": "P_ADDITIONAL_REPORTS"},
    {"title": "Invoices", "forms": "Reports and Invoices · Optional", "code": "P_INVOICES"},
    {"title": "Referral Fee Agreement -RFA", "forms": "Reports and Invoices · Optional", "code": "P_REFERRAL_FEE_AGREEMENT_RFA"},
    {"title": "CDA - Commission Disbursement Authorization", "forms": "Reports and Invoices · Optional", "code": "P_CDA_COMMISSION_DISBURSEMENT_"},
    {"title": "Verification of Property Condition - VP", "forms": "Closing Documents", "req": true, "code": "P_VERIFICATION_OF_PROPERTY_CON"},
    {"title": "Closing Statement", "forms": "Closing Documents", "req": true, "code": "P_CLOSING_STATEMENT"},
    {"title": "Conversation Log - ex. Emails, Text Messages", "forms": "Closing Documents", "req": true, "code": "P_CONVERSATION_LOG_EX_EMAILS_T"},
    {"title": "Copy of Commission Check", "forms": "Closing Documents", "req": true, "code": "P_COPY_OF_COMMISSION_CHECK"},
    {"title": "MLS Sold Printout", "forms": "Closing Documents", "req": true, "code": "P_MLS_SOLD_PRINTOUT"}
  ],
  // C.A.R. 'Residential Sales 1-4 Units' checklist (buyer side, items 1-70).
  purchase_buyer: [
    {"title": "Buyer Representation Broker Compensation - BRBC", "forms": "Buyer Representation", "req": true, "code": "P_BUYER_REPRESENTATION_BROKER_"},
    {"title": "Buyer Fin/Pers Info and/or Prefs - BFPI/BIPP", "forms": "Buyer Representation · Optional", "code": "P_BUYER_FIN_PERS_INFO_AND_OR_P"},
    {"title": "Modification of Terms (Buyer) - MTBR", "forms": "Buyer Representation · Optional", "code": "P_MODIFICATION_OF_TERMS_BUYER_"},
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
    {"title": "FHA/VA Notice & Addendum", "forms": "Sales Documentation · Optional", "code": "P_FHA_VA_NOTICE_ADDENDUM"},
    {"title": "Manufactured Home Addendum", "forms": "Sales Documentation", "req": true, "code": "P_MANUFACTURED_HOME_ADDENDUM"},
    {"title": "Counter Offers", "forms": "Sales Documentation · Optional", "code": "P_COUNTER_OFFERS"},
    {"title": "Addendums", "forms": "Sales Documentation · Optional", "code": "P_ADDENDUMS"},
    {"title": "Cancellation of Contract & Release of Deposit", "forms": "Required to request cancellation", "code": "CANCEL_CONTRACT", "cancel": true},
    {"title": "Escrow Acknowledgment of RPA - Page 17", "forms": "Escrow Documentation", "req": true, "code": "P_ESCROW_ACKNOWLEDGMENT_OF_RPA"},
    {"title": "Escrow Receipt of Earnest Money Deposit - EMD", "forms": "Escrow Documentation", "req": true, "code": "P_ESCROW_RECEIPT_OF_EARNEST_MO"},
    {"title": "Escrow Instructions", "forms": "Escrow Documentation", "req": true, "code": "P_ESCROW_INSTRUCTIONS"},
    {"title": "Escrow Amendments", "forms": "Escrow Documentation · Optional", "code": "P_ESCROW_AMENDMENTS"},
    {"title": "Commission Instructions sign by Client and Broker", "forms": "Escrow Documentation", "req": true, "code": "P_COMMISSION_INSTRUCTIONS_SIGN"},
    {"title": "Statement of Affiliated Services -InHouse Escrow", "forms": "Escrow Documentation · Optional", "code": "P_STATEMENT_OF_AFFILIATED_SERV"},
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
    {"title": "Receipt For Reports - RFR or Receipt of Docs", "forms": "Disclosures · Optional", "code": "P_RECEIPT_FOR_REPORTS_RFR_OR_R"},
    {"title": "Home Warranty or Waiver", "forms": "Disclosures", "req": true, "code": "P_HOME_WARRANTY_OR_WAIVER"},
    {"title": "Notice of Your Supplemental Prop Tax Bill - SPT", "forms": "Disclosures", "req": true, "code": "P_NOTICE_OF_YOUR_SUPPLEMENTAL_"},
    {"title": "For Your Protection Get a Home Inspection - HID (For FHA/VA)", "forms": "Disclosures · Optional", "code": "P_FOR_YOUR_PROTECTION_GET_A_HO"},
    {"title": "Lead-Base Paint Hazards Disclosure- Before 1978", "forms": "Disclosures · Optional", "code": "P_LEAD_BASE_PAINT_HAZARDS_DISC"},
    {"title": "Water Heater and Smoke Detector - WHS If No TDS", "forms": "Disclosures · Optional", "code": "P_WATER_HEATER_AND_SMOKE_DETEC"},
    {"title": "Earthquake Hazards Report Signed by All Pre-1960", "forms": "Disclosures · Optional", "code": "P_EARTHQUAKE_HAZARDS_REPORT_SI"},
    {"title": "Notice to Perform / Demand to Close Escrow -NBP,NSP,DCE", "forms": "Disclosures · Optional", "code": "P_NOTICE_TO_PERFORM_DEMAND_TO_"},
    {"title": "Request For Repairs & Response (RR & RRRR)", "forms": "Disclosures · Optional", "code": "P_REQUEST_FOR_REPAIRS_RESPONSE"},
    {"title": "Contingency Removals - CR", "forms": "Disclosures · Optional", "code": "P_CONTINGENCY_REMOVALS_CR"},
    {"title": "Solar Advisory and Questionnaire", "forms": "Disclosures · Optional", "code": "P_SOLAR_ADVISORY_AND_QUESTIONN"},
    {"title": "Extension of Time- ETA", "forms": "Disclosures · Optional", "code": "P_EXTENSION_OF_TIME_ETA"},
    {"title": "Seller to Remain in Possession - SIP", "forms": "Disclosures · Optional", "code": "P_SELLER_TO_REMAIN_IN_POSSESSI"},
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
    {"title": "Appraisal Report", "forms": "Reports and Invoices · Optional", "code": "P_APPRAISAL_REPORT"},
    {"title": "CCRS & HOA Signed Receipt", "forms": "Reports and Invoices · Optional", "code": "P_CCRS_HOA_SIGNED_RECEIPT"},
    {"title": "Additional Reports", "forms": "Reports and Invoices · Optional", "code": "P_ADDITIONAL_REPORTS"},
    {"title": "Invoices", "forms": "Reports and Invoices · Optional", "code": "P_INVOICES"},
    {"title": "Referral Fee Agreement -RFA", "forms": "Reports and Invoices · Optional", "code": "P_REFERRAL_FEE_AGREEMENT_RFA"},
    {"title": "CDA - Commission Disbursement Authorization", "forms": "Reports and Invoices · Optional", "code": "P_CDA_COMMISSION_DISBURSEMENT_"},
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
function applyParkNotRequired_(t) {
  if (!t || !isMhPark_(t)) return;
  itemsOf(t.id).forEach(function (i) {
    if (MH_PARK_OPTIONAL[i.code]) i.req = false;
  });
}

/** Intake field definitions (server-side validation; the frontend renders the same keys). */
var INTAKE_REQUIRED = {
  listing: ['address', 'city', 'zip', 'listingDate', 'expirationDate', 'listPrice', 'sellers', 'listingCommission'],
  purchase: ['address', 'city', 'zip', 'side', 'contractDate', 'estCloseDate', 'purchasePrice', 'emdAmount', 'buyers', 'sellers', 'otherAgentName', 'otherAgentBrokerage', 'escrowCompany'],
  lease_listing: ['address', 'city', 'zip', 'listingDate', 'expirationDate', 'monthlyRent', 'landlords', 'listingCommission'],
  lease: ['address', 'city', 'zip', 'side', 'leaseStart', 'monthlyRent', 'landlords', 'tenants', 'otherAgentName', 'otherAgentBrokerage'],
  referral: ['clientName', 'referredTo', 'referralFee', 'location']
};

var TYPE_LABELS = { listing: 'Listing', purchase: 'Purchase', lease_listing: 'Lease Listing', lease: 'Lease', referral: 'Referral' };
var STATUSES = ['Active', 'In Escrow', 'Closed', 'Expired Contract', 'Cancelled'];
function Fail(msg, code) { var e = new Error(msg); e.code = code || 'ERR'; e.tc = true; throw e; }
var seq = 100;
function nid(p) { return p + (++seq).toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase(); }
function now() { return new Date().toISOString(); }
function daysAgo(n) { var d = new Date(); d.setDate(d.getDate() - n); return d.toISOString(); }
function day(n) { return daysAgo(-n).slice(0, 10); }
function addYears(iso, y) { var d = new Date(String(iso).slice(0, 10) + 'T12:00:00'); d.setFullYear(d.getFullYear() + y); return d.toISOString().slice(0, 10); }
function num(v) { return Number(String(v || '').replace(/[^0-9.]/g, '')) || 0; }
function names(a) { return (a || []).map(function (p) { return p.name; }).join(', '); }
var PDF_B64 = 'JVBERi0xLjQKMSAwIG9iajw8L1R5cGUvQ2F0YWxvZy9QYWdlcyAyIDAgUj4+ZW5kb2JqCjIgMCBvYmo8PC9UeXBlL1BhZ2VzL0tpZHNbMyAwIFJdL0NvdW50IDE+PmVuZG9iagozIDAgb2JqPDwvVHlwZS9QYWdlL1BhcmVudCAyIDAgUi9NZWRpYUJveFswIDAgNjEyIDc5Ml0vQ29udGVudHMgNCAwIFIvUmVzb3VyY2VzPDwvRm9udDw8L0YxIDUgMCBSPj4+Pj4+ZW5kb2JqCjQgMCBvYmo8PC9MZW5ndGggNTk+PnN0cmVhbQpCVCAvRjEgMjQgVGYgNzIgNzAwIFRkIChEZW1vIGRvY3VtZW50IC0gc2FtcGxlIG9ubHkpIFRqIEVUCmVuZHN0cmVhbQplbmRvYmoKNSAwIG9iajw8L1R5cGUvRm9udC9TdWJ0eXBlL1R5cGUxL0Jhc2VGb250L0hlbHZldGljYT4+ZW5kb2JqCnRyYWlsZXI8PC9Sb290IDEgMCBSPj4KJSVFT0YK';

var DB = { users: [], txns: [], items: [], docs: [], notes: [], audit: [], sessions: {} };
DB.users.push({ id: 'U1', username: 'admin@demo.test', pw: 'demo', name: 'Enrique Esparza', firstName: 'Enrique', lastName: 'Esparza', email: 'admin@demo.test', phone: '', dre: '01926362', role: 'admin', owner: true, active: true, mustChange: false, lastLogin: daysAgo(1), locked: false });
DB.users.push({ id: 'U2', username: 'agent@demo.test', pw: 'demo', name: 'Alex Rivera', firstName: 'Alex', lastName: 'Rivera', email: 'agent@demo.test', phone: '', role: 'agent', owner: false, active: true, mustChange: false, lastLogin: daysAgo(2), locked: false });
DB.users.push({ id: 'U6gIZHfhfvzyi5I', username: 'lilia@demo.test', pw: 'demo', name: 'Lilia Amador', firstName: 'Lilia', lastName: 'Amador', email: 'lilia@demo.test', phone: '', role: 'agent', owner: false, active: true, mustChange: false, lastLogin: daysAgo(1), locked: false });
DB.users.push({ id: 'U3', username: 'sample@demo.test', pw: '', name: 'Sample Agent', firstName: 'Sample', lastName: 'Agent', email: 'sample@demo.test', phone: '', role: 'agent', owner: false, active: true, mustChange: true, lastLogin: '', locked: false });
DB.users.push({ id: 'U4', username: 'nosplit@demo.test', pw: 'demo', name: 'Casey Blank', firstName: 'Casey', lastName: 'Blank', email: 'nosplit@demo.test', phone: '951-555-0199', role: 'agent', owner: false, active: true, mustChange: false, lastLogin: '', locked: false });

function user(id) { return DB.users.filter(function (u) { return u.id === id; })[0]; }
function mName(v, label) { var s = String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim(); if (!s) Fail(label + ' is required.'); if (s.length > 50) Fail(label + ' must be 50 characters or fewer.'); return s; }
function pub(u) { return { id: u.id, username: u.username, name: u.name, firstName: u.firstName || '', lastName: u.lastName || '', email: u.email, role: u.role, owner: !!u.owner, mustChange: !!u.mustChange }; }
function txn(id) { return DB.txns.filter(function (t) { return t.id === id; })[0]; }
function itemsOf(id) { return DB.items.filter(function (i) { return i.txnId === id; }); }
function docsOfItem(id) { return DB.docs.filter(function (d) { return d.itemId === id && !d.removed; }); }
function isFinal(t) { return t.status === 'Closed' || t.status === 'Cancelled'; }
function audit(t, by, action) { DB.audit.push({ txnId: t, ts: now(), by: by, action: action }); }
function addItems(t) {
  var have = {}; itemsOf(t.id).forEach(function (i) { have[i.code] = i; });
  var tpl = checklistTemplate_(t.type, t.side), added = 0, codes = {};
  tpl.forEach(function (x) {
    codes[x.code] = 1;
    if (have[x.code]) {
      have[x.code].active = true;
      have[x.code].title = x.title;
      have[x.code].forms = x.forms;
      if (MH_PARK_OPTIONAL[x.code]) have[x.code].req = parkReq_(t, x.code, x.req);
      return;
    }
    DB.items.push({ id: nid('I'), txnId: t.id, code: x.code, title: x.title, customTitle: '', forms: x.forms, phase: x.phase, req: parkReq_(t, x.code, x.req), misc: !!x.misc, cancel: !!x.cancel, active: true, status: 'Missing', reviewNote: '', reviewedAt: '' });
    added++;
  });
  itemsOf(t.id).forEach(function (i) { if (!codes[i.code]) i.active = false; });
  applyParkNotRequired_(t);
  return added;
}
function recompute(i) {
  var docs = docsOfItem(i.id), s = 'Missing';
  if (docs.length) {
    if (docs.some(function (d) { return d.status === 'Pending'; })) s = 'Pending';
    else { var r = docs.filter(function (d) { return d.reviewedAt; }).sort(function (a, b) { return String(b.reviewedAt).localeCompare(String(a.reviewedAt)); }); s = r.length ? r[0].status : 'Pending'; }
  }
  i.status = s;
}
function progress(items) {
  var p = { required: 0, approved: 0, rejected: 0, pending: 0 };
  items.forEach(function (i) { if (!i.active) return; if (i.status === 'Rejected') p.rejected++; if (i.status === 'Pending') p.pending++; if (i.req) { p.required++; if (i.status === 'Approved') p.approved++; } });
  return p;
}
function title(t) { return t.address ? t.address + (t.city ? ', ' + t.city : '') : 'Referral – ' + ((t.intake || {}).clientName || ''); }
function clientLine(t) {
  var i = t.intake || {};
  if (t.type === 'listing') return 'Sellers: ' + names(i.sellers);
  if (t.type === 'purchase') return t.side === 'seller' ? 'Sellers: ' + names(i.sellers) : 'Buyers: ' + names(i.buyers);
  if (t.type === 'lease_listing') return 'Landlords: ' + names(i.landlords);
  if (t.type === 'lease') return t.side === 'landlord' ? 'Landlords: ' + names(i.landlords) : 'Tenants: ' + names(i.tenants);
  return 'Client: ' + (i.clientName || '');
}
function keyDate(t) {
  var i = t.intake || {};
  if (t.status === 'Closed') return 'Closed ' + String(t.closedAt).slice(0, 10);
  if (t.status === 'Cancelled') return 'Cancelled ' + String(t.cancelledAt).slice(0, 10);
  if (t.type === 'listing' || t.type === 'lease_listing') return 'Expires ' + (i.expirationDate || '');
  if (t.type === 'purchase') return 'Est. close ' + (i.estCloseDate || '');
  if (t.type === 'lease') return 'Lease start ' + (i.leaseStart || '');
  return 'Est. close ' + (i.expectedClose || '');
}
function summary(t) {
  return { id: t.id, type: t.type, typeLabel: TYPE_LABELS[t.type], side: t.side, status: t.status, title: title(t), clients: clientLine(t), keyDate: keyDate(t),
    agentName: (user(t.agentId) || {}).name, agentId: t.agentId, progress: progress(itemsOf(t.id)), cancelPending: !!(t.cancelRequest && t.cancelRequest.state === 'pending'), updatedAt: t.updatedAt, escrowNumber: (t.intake || {}).escrowNumber || '' };
}
function relistQ(t) { return (t.type === 'purchase' && t.side !== 'buyer') || (t.type === 'lease' && t.side !== 'tenant'); }
function validSide(type, side) {
  if (type === 'purchase') return ['buyer', 'seller', 'both'].indexOf(side) >= 0 ? side : Fail('Choose who we represent.', 'INTAKE');
  if (type === 'lease') return ['tenant', 'landlord', 'both'].indexOf(side) >= 0 ? side : Fail('Choose who we represent.', 'INTAKE');
  return type === 'listing' ? 'seller' : type === 'lease_listing' ? 'landlord' : 'referral';
}
function requireIntake(type, intake) {
  var keys = INTAKE_REQUIRED[type].slice();
  if (type === 'purchase' || type === 'lease') {
    var side = intake.side;
    if (side === 'buyer' || side === 'tenant') keys.push('buyerBrokerComp');
    else if (side === 'both') { keys.push('listingCommission'); keys.push('buyerBrokerComp'); }
    else keys.push('listingCommission');
    keys.push('commission');
  }
  var miss = keys.filter(function (k) { var v = intake[k]; return Array.isArray(v) ? !v.length : !String(v || '').trim(); });
  if (miss.length) Fail('Please complete: ' + miss.join(', '), 'INTAKE');
}
function mkTxn(type, intake, agentId, extra) {
  intake.side = validSide(type, intake.side);
  var t = Object.assign({ id: nid('T'), type: type, side: intake.side, status: (type === 'purchase' || type === 'lease') ? 'In Escrow' : 'Active', agentId: agentId, address: intake.address || '', city: intake.city || '', zip: intake.zip || '',
    intake: intake, parentId: '', childId: '', convertedFrom: '', cancelRequest: null, createdAt: now(), updatedAt: now(), closedAt: '', cancelledAt: '', retentionUntil: '' }, extra || {});
  DB.txns.push(t); addItems(t); return t;
}
function addDoc(t, item, name, by, status, extra) {
  var d = Object.assign({ id: nid('D'), txnId: t.id, itemId: item ? item.id : '', name: name, mime: 'application/pdf', size: 1024, pages: 1, kind: 'file', sourceDocId: '', pageRange: '', status: item ? (status || 'Pending') : 'Stored',
    uploadedBy: by, uploadedAt: now(), reviewNote: '', reviewedAt: status === 'Approved' || status === 'Rejected' ? now() : '', removed: false, removedAt: '', removedBy: '', removeReason: '', purgeStatus: '', b64: PDF_B64 }, extra || {});
  DB.docs.push(d); if (item) recompute(item); return d;
}
function seedApprove(t, n, by) { itemsOf(t.id).filter(function (i) { return i.active && i.req; }).slice(0, n).forEach(function (i) { addDoc(t, i, i.title + '.pdf', by, 'Approved'); }); }
function P(n, ph, em) { return { name: n, phone: ph || '', email: em || '' }; }
(function seed() {
  var a = mkTxn('listing', { address: '1420 Vista Del Mar', unit: '2', city: 'Riverside', state: 'CA', zip: '92506', propertyType: 'Single Family', listingDate: day(-20), expirationDate: day(160), listPrice: '849000', sellers: [P('Maria Lopez', '951-555-0101')], listingCommission: '2.5', listingCommissionType: 'percent', buyerBrokerComp: '2', buyerBrokerCompType: 'percent', mlsNumber: 'IV26100001' }, 'U2');
  seedApprove(a, 6, 'U2');
  var it = itemsOf(a.id); addDoc(a, it[6], 'Seller questionnaire signed.pdf', 'U2', 'Pending');
  var rj = it[7]; var rd = addDoc(a, rj, 'Disclosure.pdf', 'U2', 'Rejected'); rd.reviewNote = 'Page 3 is missing the seller initials.'; recompute(rj); rj.reviewNote = rd.reviewNote;
  DB.notes.push({ id: nid('N'), txnId: a.id, itemId: rj.id, userId: 'U1', kind: 'rejection', text: 'Page 3 is missing the seller initials.', createdAt: daysAgo(1) });
  addDoc(a, null, 'Listing packet (full).pdf', 'U2', '', { kind: 'packet', pages: 14 });
  var b = mkTxn('purchase', { address: '88 Canyon Crest Dr', unit: '5', city: 'Corona', state: 'CA', zip: '92882', side: 'buyer', contractDate: day(-12), estCloseDate: day(18), purchasePrice: '615000', emdAmount: '10000', buyers: [P('James & Ana Rivera')], sellers: [P('Owner of record')], otherAgentName: 'Dana Cho', otherAgentBrokerage: 'Corona Homes', escrowCompany: 'Inland Escrow', escrowNumber: 'IE-44821', commission: '2.5', commissionType: 'percent' }, 'U2');
  seedApprove(b, 9, 'U2'); addDoc(b, itemsOf(b.id)[9], 'Inspection report.pdf', 'U2', 'Pending');
  var c = mkTxn('purchase', { address: '3021 Mission Inn Ave', city: 'Riverside', zip: '92507', side: 'seller', contractDate: day(-50), estCloseDate: day(-20), purchasePrice: '730000', finalPrice: '725000', emdAmount: '15000', buyers: [P('K. Nguyen')], sellers: [P('Robert Hall')], otherAgentName: 'Sam Ortiz', otherAgentBrokerage: 'Mission Realty', escrowCompany: 'Inland Escrow', listingCommission: '2.5', listingCommissionType: 'percent', commission: '2.5', commissionType: 'percent' }, 'U1', { status: 'Closed', closedAt: day(-20), retentionUntil: addYears(day(-20), 7) });
  seedApprove(c, 40, 'U1');
  var d = mkTxn('purchase', { address: '9 Orchard Ln', city: 'Fontana', zip: '92335', side: 'both', contractDate: day(-140), estCloseDate: day(-110), purchasePrice: '540000', finalPrice: '540000', emdAmount: '8000', buyers: [P('L. Chen')], sellers: [P('S. Patel')], otherAgentName: 'Riley Chen', otherAgentBrokerage: 'Orchard Realty', escrowCompany: 'First Escrow', listingCommission: '2.5', listingCommissionType: 'percent', buyerBrokerComp: '2.5', buyerBrokerCompType: 'percent', commission: '2.5', commissionType: 'percent' }, 'U2', { status: 'Closed', closedAt: day(-110), retentionUntil: addYears(day(-110), 7) });
  seedApprove(d, 40, 'U2');
  var e = mkTxn('purchase', { address: '510 Lemon St', city: 'Riverside', zip: '92501', side: 'buyer', contractDate: day(-260), estCloseDate: day(-230), purchasePrice: '480000', finalPrice: '475000', emdAmount: '5000', buyers: [P('D. Morales')], sellers: [P('T. King')], otherAgentName: 'Alex Kim', otherAgentBrokerage: 'Lemon Realty', escrowCompany: 'Inland Escrow', buyerBrokerComp: '2.5', buyerBrokerCompType: 'percent', commission: '2.5', commissionType: 'percent' }, 'U1', { status: 'Closed', closedAt: day(-230), retentionUntil: addYears(day(-230), 7) });
  seedApprove(e, 40, 'U1');
  var f = mkTxn('lease_listing', { address: '77 Magnolia Ave #4', city: 'Riverside', zip: '92506', listingDate: day(-8), expirationDate: day(80), monthlyRent: '2400', landlords: [P('Westside Holdings LLC')], listingCommission: '2400', listingCommissionType: 'amount' }, 'U2');
  seedApprove(f, 2, 'U2');
  var g = mkTxn('lease', { address: '12 Arlington Ave', city: 'Riverside', zip: '92503', side: 'landlord', leaseStart: day(-30), monthlyRent: '2900', landlords: [P('A. Gomez')], tenants: [P('M. Brooks')], otherAgentName: 'Jordan Hale', otherAgentBrokerage: 'Arlington Leasing', listingCommission: '2900', listingCommissionType: 'amount', commission: '2900', commissionType: 'amount' }, 'U1', { status: 'Closed', closedAt: day(-30), retentionUntil: addYears(day(-30), 7) });
  seedApprove(g, 40, 'U1');
  var hh = mkTxn('referral', { clientName: 'Paula Diaz', referredTo: 'Agent in Phoenix, AZ', referralFee: '25%', location: 'Phoenix, AZ', expectedClose: day(45) }, 'U2');
  var i2 = mkTxn('listing', { address: '450 Palm Dr', city: 'Moreno Valley', zip: '92553', listingDate: day(-200), expirationDate: day(-20), listPrice: '520000', sellers: [P('Grace Kim')], listingCommission: '2.5', listingCommissionType: 'percent' }, 'U1', { status: 'Expired Contract', retentionUntil: addYears(day(-20), 7) });
  seedApprove(i2, 5, 'U1');
  var j = mkTxn('purchase', { address: '2205 Sunset Ridge', city: 'Norco', zip: '92860', side: 'seller', contractDate: day(-6), estCloseDate: day(24), purchasePrice: '1150000', emdAmount: '20000', buyers: [P('B. Allen')], sellers: [P('C. Ortiz')], otherAgentName: 'Morgan Blake', otherAgentBrokerage: 'Sunset Realty', escrowCompany: 'First Escrow', listingCommission: '2', listingCommissionType: 'percent', commission: '2', commissionType: 'percent' }, 'U2', { convertedFrom: 'listing' });
  seedApprove(j, 12, 'U2');
  var ci = itemsOf(j.id).filter(function (x) { return x.cancel && x.active; })[0]; addDoc(j, ci, 'Cancellation of Contract signed.pdf', 'U2', 'Pending');
  j.cancelRequest = { state: 'pending', requestedAt: daysAgo(0), requestedBy: 'U2', requestedByName: 'Zina (sample agent)', reason: 'Buyer could not qualify for the loan.', relist: true };
  var blank = mkTxn('purchase', { address: '15 Blank St', city: 'Riverside', zip: '92501', side: 'buyer', contractDate: day(-3), estCloseDate: day(21), purchasePrice: '400000', emdAmount: '5000', buyers: [P('Casey Client')], sellers: [P('Seller of record')], otherAgentName: 'Pat Lee', otherAgentBrokerage: 'Other Co', escrowCompany: 'Inland Escrow', escrowNumber: 'IE-15', commission: '2.5', commissionType: 'percent' }, 'U4');
  seedApprove(blank, 999, 'U4');
  blank.closeRequest = { state: 'pending', closeDate: day(2), finalPrice: '400000', requestedBy: 'U4', requestedByName: 'Casey Blank', requestedAt: daysAgo(0) };
  DB.txns.forEach(function (t, k) { t.updatedAt = daysAgo(k); audit(t.id, (user(t.agentId) || {}).username, 'transaction_created'); });
})();
var DEMO_STATE_KEY = 'tc_demo_state';
function saveDemoState() {
  var raw = JSON.stringify({ seq: seq, DB: DB });
  try { sessionStorage.setItem(DEMO_STATE_KEY, raw); } catch (e) { /* private mode keeps the sample data for this page only */ }
  try { localStorage.setItem(DEMO_STATE_KEY, raw); } catch (e2) { /* ignore quota or private mode */ }
}
function restoreDemoState() {
  try {
    var saved = JSON.parse(sessionStorage.getItem(DEMO_STATE_KEY) || localStorage.getItem(DEMO_STATE_KEY) || 'null');
    if (!saved || !saved.DB || !Array.isArray(saved.DB.txns) || !saved.DB.txns.length || !saved.DB.sessions) return;
    seq = Number(saved.seq) || seq;
    DB = saved.DB;
  } catch (e) { /* start from the seeded sample data */ }
}
restoreDemoState();
if (!Array.isArray(DB.partners)) DB.partners = seedPreferredPartners();
saveDemoState();
function access(u, id) { var t = txn(id); if (!t || (u.role !== 'admin' && t.agentId !== u.id)) Fail('Transaction not found.'); return t; }
function needAdmin(u) { if (u.role !== 'admin') Fail('Admins only.', 'FORBIDDEN'); }
function seedPreferredPartners() {
  var ts = now();
  return [
    { id: 'escrow-safeguard', type: 'escrow', company: 'Safeguard Escrow', contact_name: '', phone: '(909) 966-4488', email: 'team@safeguardescrowinc.com', nmls: '', aliases: 'safeguard,safe guard,sage guard,safeguardescrow', active: true, created_at: ts, updated_at: ts },
    { id: 'lender-eileen-mirabal', type: 'lender', company: 'Exclusive Mortgage Company', contact_name: 'Eileen Mirabal', phone: '714-362-6087', email: 'eileen@yourlendingteam.net', nmls: '1587467', aliases: 'eileen,mirabal,yourlendingteam', active: true, created_at: ts, updated_at: ts },
    { id: 'lender-mike-berrios', type: 'lender', company: 'Integrity Home Finance', contact_name: 'Mike Berrios', phone: '909-841-3843', email: 'berriosteam@ihfloans.com', nmls: '155795', aliases: 'mike,berrios,integrity,ihfloans', active: true, created_at: ts, updated_at: ts },
    { id: 'lender-enrique-esparza', type: 'lender', company: 'Exclusive Mortgage Company', contact_name: 'Enrique Esparza', phone: '', email: 'loansbyenrique@gmail.com', nmls: '', aliases: 'enrique,esparza,loansbyenrique', active: true, created_at: ts, updated_at: ts }
  ];
}
function partnerText(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }
function partnerAliases(p) {
  var bits = [];
  function add(raw) { String(raw || '').toLowerCase().split(/[^a-z0-9]+/).forEach(function (w) { if (w && bits.indexOf(w) < 0) bits.push(w); }); }
  add(p.company); add(p.contact_name);
  var email = String(p.email || '').toLowerCase();
  if (email) { add(email.split('@')[0]); add(email); }
  return bits.join(',');
}
function partnerOut(p) {
  return { id: partnerText(p.id), type: partnerText(p.type).toLowerCase(), company: partnerText(p.company), contact_name: partnerText(p.contact_name), phone: partnerText(p.phone), email: partnerText(p.email), nmls: partnerText(p.nmls), aliases: partnerText(p.aliases).toLowerCase(), active: p.active !== false && p.active !== 'false' && p.active !== 0 && p.active !== '0', created_at: partnerText(p.created_at), updated_at: partnerText(p.updated_at) };
}
function touch(t) { t.updatedAt = now(); }
var A = {};
A.ping = function () { return { pong: true, features: ['crm', 'crm_note_delete', 'close_approval', 'crm_spouse', 'crm_campaigns', 'crm_workspace', 'crm_listing_alerts', 'messaging', 'messaging_bulk', 'messaging_twilio', 'messaging_email', 'batch_review', 'large_upload', 'v150', 'hub_files'] }; };
A.getPreferredPartners = function () {
  if (!Array.isArray(DB.partners)) DB.partners = seedPreferredPartners();
  return { partners: DB.partners.map(partnerOut) };
};
A.savePreferredPartner = function (b, u) {
  needAdmin(u);
  if (!Array.isArray(DB.partners)) DB.partners = seedPreferredPartners();
  var raw = (b && b.partner) || {};
  var type = partnerText(raw.type).toLowerCase();
  if (type !== 'escrow' && type !== 'lender') Fail('Partner type must be escrow or lender.');
  var company = partnerText(raw.company);
  if (!company) Fail('Company is required.');
  var id = partnerText(raw.id);
  var idx = id ? DB.partners.map(function (p) { return p.id; }).indexOf(id) : -1;
  var existing = idx >= 0 ? DB.partners[idx] : null;
  var partner = {
    id: id, type: type, company: company,
    contact_name: partnerText(raw.contact_name != null ? raw.contact_name : raw.contactName),
    phone: partnerText(raw.phone), email: partnerText(raw.email), nmls: partnerText(raw.nmls),
    aliases: partnerText(raw.aliases).toLowerCase(),
    active: raw.active == null ? true : !(raw.active === false || raw.active === 'false' || raw.active === 0 || raw.active === '0'),
    created_at: existing ? existing.created_at : now(), updated_at: now()
  };
  if (!partner.aliases) partner.aliases = partnerAliases(partner);
  if (!partner.id) {
    var base = (type === 'lender' ? 'lender' : 'escrow') + '-' + String(partner.contact_name || partner.company).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    partner.id = base; var n = 2;
    while (DB.partners.some(function (p) { return p.id === partner.id; })) partner.id = base + '-' + (n++);
  }
  if (idx >= 0) DB.partners[idx] = partner; else DB.partners.push(partner);
  return { partner: partnerOut(partner), partners: DB.partners.map(partnerOut) };
};
A.deletePreferredPartner = function (b, u) {
  needAdmin(u);
  var id = partnerText(b && b.id);
  if (!id) Fail('Partner id is required.');
  var before = (DB.partners || []).length;
  DB.partners = (DB.partners || []).filter(function (p) { return p.id !== id; });
  if (DB.partners.length === before) Fail('Partner not found.', 'NOT_FOUND');
  return { partners: DB.partners.map(partnerOut) };
};
var DEMO_PDF = 'JVBERi0xLjEKMSAwIG9iago8PC9UeXBlL0NhdGFsb2cvUGFnZXMgMiAwIFI+PgplbmRvYmoKMiAwIG9iago8PC9UeXBlL1BhZ2VzL0tpZHNbMyAwIFJdL0NvdW50IDE+PgplbmRvYmoKMyAwIG9iago8PC9UeXBlL1BhZ2UvTWVkaWFCb3hbMCAwIDMwMCA0MDBdL1BhcmVudCAyIDAgUj4+CmVuZG9iagp0cmFpbGVyCjw8L1Jvb3QgMSAwIFI+PgpzdGFydHhyZWYKMjAKJSVFT0YK';
A.hubPrivate = function () {
  return { content: {
    'site.checklists': [
      { title: 'Residential Listing', href: '#/file/checklist-listing' },
      { title: 'Residential Purchase', href: '#/file/checklist-purchase' },
      { title: 'Lease', href: '#/file/checklist-lease' }
    ],
    'site.officeDocs': [
      { title: 'CDA', href: 'https://app.enesmarealty.com/forms/cda.html', ext: true },
      { title: 'Invoice', href: 'https://app.enesmarealty.com/forms/invoice.html', ext: true },
      { title: 'W-9', href: '#/w9' }
    ],
    legal: {
      title: 'Member Legal Services',
      tel: '(213) 739-8282',
      brokerTel: '(213) 739-8350',
      revised: 'Revised 2026',
      items: [
        { q: 'Who May Call?', a: '<p>C.A.R. members in good standing.</p>' },
        { q: 'What Does The Hotline Cover?', a: '<p>California real estate forms and practice questions.</p>' }
      ]
    },
    policies: '<p class="tag">UNDERPROMISE &amp; OVERDELIVER</p><h1>Policies &amp; Procedures</h1><p>ENESMA Realty brokerage manual.</p>',
    policiesPdfHref: '#/file/policies'
  } };
};
A.hubFile = function (b) {
  var key = String(b.key || 'document');
  return { name: key + '.pdf', mime: 'application/pdf', base64: DEMO_PDF };
};
A.hubW9 = function () { return { base64: DEMO_PDF }; };
A.login = function (b) {
  var e = String(b.email || b.username || '').trim().toLowerCase(); if (e === 'admin' || e === 'agent') e += '@demo.test';
  var u = DB.users.filter(function (x) { return x.username === e; })[0];
  // Same rules as the live backend: one generic message, and 5 misses lock the email for 15 minutes.
  DB.fails = DB.fails || {}; var f = DB.fails[e] || { n: 0, until: 0 };
  if (f.until > Date.now()) Fail('Too many attempts. Try again in 15 minutes.', 'LOCKED');
  if (!u || !u.pw || u.pw !== b.password || !u.active) {
    f.n++; if (f.n >= 5) { f.until = Date.now() + 15 * 60 * 1000; f.n = 0; if (u) u.locked = true; } DB.fails[e] = f;
    Fail('Invalid email or password.');
  }
  delete DB.fails[e]; u.locked = false;
  var tok = nid('S') + nid('S'); DB.sessions[tok] = u.id; u.lastLogin = now();
  return { token: tok, user: pub(u) };
};
A.requestPasswordCode = function (b) {
  var e = String(b.email || '').trim().toLowerCase(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) Fail('Enter your email address.');
  DB.codes = DB.codes || {}; DB.codes[e] = '123456'; return { sent: true, demoCode: '123456' };
};
A.resetPasswordWithCode = function (b) {
  var e = String(b.email || '').trim().toLowerCase(), u = DB.users.filter(function (x) { return x.username === e && x.active; })[0];
  if (!u || !DB.codes || DB.codes[e] !== String(b.code || '').trim()) Fail('That code is invalid or expired. Request a new one. (Demo code: 123456)');
  var p = String(b.newPassword || ''); if (p.length < 10 || !/[A-Za-z]/.test(p) || !/\d/.test(p)) Fail('Use at least 10 characters with letters and numbers.');
  u.pw = p; u.mustChange = false; delete DB.codes[e];
  var tok = nid('S') + nid('S'); DB.sessions[tok] = u.id; u.lastLogin = now(); return { token: tok, user: pub(u) };
};
A.logout = function (b) { delete DB.sessions[b.token]; return {}; };
A.me = function (b, u) { return { user: pub(u) }; };
A.changePassword = function (b, u) {
  if (b.current !== u.pw) Fail('Your current password is not correct.');
  var p = String(b.newPassword || ''); if (p.length < 10 || !/[A-Za-z]/.test(p) || !/\d/.test(p)) Fail('Use at least 10 characters with letters and numbers.');
  u.pw = p; u.mustChange = false;
  Object.keys(DB.sessions).forEach(function (t) { if (DB.sessions[t] === u.id) delete DB.sessions[t]; }); // sign out everywhere
  var tok = nid('S') + nid('S'); DB.sessions[tok] = u.id; return { user: pub(u), token: tok };
};
A.listUsers = function (b, u) { needAdmin(u); return DB.users.map(function (x) { var p = (EBD.agents && EBD.agents[x.id]) || {}; return { id: x.id, username: x.username, name: x.name, firstName: x.firstName || '', lastName: x.lastName || '', email: x.email, phone: x.phone, role: x.role, owner: !!x.owner, active: x.active, mustChange: x.mustChange, lastLogin: x.lastLogin, locked: x.locked, splitPct: p.splitPct === undefined || p.splitPct === '' ? '' : p.splitPct, capAmount: capShown(p) }; }); };
A.createUser = function (b, u) {
  needAdmin(u); var em = String(b.email || b.username || '').trim().toLowerCase();
  var fn = mName(b.firstName, 'First name'), ln = mName(b.lastName, 'Last name');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) Fail('Enter a valid email.');
  if (DB.users.some(function (x) { return x.username === em; })) Fail('A user with that email already exists.');
  var nu = { id: nid('U'), username: em, pw: '', name: fn + ' ' + ln, firstName: fn, lastName: ln, email: em, phone: b.phone || '', role: 'agent', owner: false, active: true, mustChange: true, lastLogin: '', locked: false };
  DB.users.push(nu);
  if (b.splitPct !== undefined && b.splitPct !== '') saveSplit(nu.id, b);
  return { user: pub(nu), tempPassword: '' };
};
A.setUserDre = function (b, u) { needAdmin(u); var x = user(b.userId); if (!x) Fail('User not found.'); var d = String(b.dre || '').replace(/\D/g, ''); if (d && d.length !== 8) Fail('Enter the 8-digit DRE #.'); x.dre = d; return { userId: x.id, dre: d }; };
A.getUserDres = function (b, u) { var o = {}; DB.users.forEach(function (x) { if (u.role === 'admin' || x.id === u.id) o[x.id] = x.dre || ''; }); return { dres: o }; };
A.updateUser = function (b, u) { needAdmin(u); var x = user(b.userId); if (!x) Fail('User not found.'); if (x.owner && !u.owner) Fail('Only the owner can edit this account.');
  var fn = mName(b.firstName, 'First name'), ln = mName(b.lastName, 'Last name'); x.firstName = fn; x.lastName = ln; x.name = fn + ' ' + ln; if (b.phone !== undefined) x.phone = String(b.phone).slice(0, 40);
  return { user: A.listUsers({}, u).filter(function (y) { return y.id === x.id; })[0] }; };
A.resetPassword = function (b, u) { needAdmin(u); var x = user(b.userId); if (!x) Fail('User not found.'); if (x.owner && !u.owner) Fail('Only the owner can reset this account.'); x.pw = ''; x.mustChange = true; x.locked = false;
  Object.keys(DB.sessions).forEach(function (t) { if (DB.sessions[t] === x.id) delete DB.sessions[t]; });
  DB.codes = DB.codes || {}; DB.codes[x.username] = '123456'; return { emailed: true, tempPassword: '' }; };
A.setUserActive = function (b, u) { needAdmin(u); var x = user(b.userId); if (!x || x.owner) Fail('Cannot change this user.'); x.active = !!b.active; return {}; };
A.createTransaction = function (b, u) {
  if (!TYPE_LABELS[b.type]) Fail('Choose a transaction type.');
  var intake = Object.assign({}, b.intake || {}); intake.side = validSide(b.type, intake.side); requireIntake(b.type, intake);
  var agentId = (b.agentId && u.role === 'admin') ? b.agentId : u.id;
  var t = mkTxn(b.type, intake, agentId); audit(t.id, u.username, 'transaction_created'); return { id: t.id };
};
A.updateIntake = function (b, u) {
  var t = access(u, b.id); if (isFinal(t) && u.role !== 'admin') Fail('This file is ' + t.status + '.');
  var intake = Object.assign({}, t.intake, b.intake || {}); intake.side = t.side; requireIntake(t.type, intake);
  t.intake = intake; t.address = intake.address || t.address; t.city = intake.city || t.city; t.zip = intake.zip || t.zip; addItems(t); touch(t); audit(t.id, u.username, 'intake_updated'); return {};
};
A.convert = function (b, u) {
  var t = access(u, b.id), to = { listing: 'purchase', lease_listing: 'lease' }[t.type];
  if (!to) Fail('Only listings and lease listings can be converted.'); if (isFinal(t)) Fail('This file is ' + t.status + '.');
  if (t.cancelRequest && t.cancelRequest.state === 'pending') Fail('A cancellation request is pending on this file.');
  var intake = Object.assign({}, t.intake, b.intake || {}), side = b.side || intake.side;
  side = to === 'purchase' ? (side === 'both' ? 'both' : 'seller') : (side === 'both' ? 'both' : 'landlord'); intake.side = side; requireIntake(to, intake);
  var from = t.type; Object.assign(t, { type: to, side: side, status: 'In Escrow', intake: intake, convertedFrom: from, address: intake.address, city: intake.city, zip: intake.zip }); touch(t);
  var added = addItems(t); audit(t.id, u.username, to === 'purchase' ? 'accepted_contract' : 'converted'); return { id: t.id, added: added };
};
A.dashboard = function (b, u) {
  var scope = u.role === 'admin' && b.scope === 'company' ? 'company' : 'personal';
  var list = DB.txns.filter(function (t) { return scope === 'company' || t.agentId === u.id; });
  var counts = { listings: 0, purchases: 0, leaseListings: 0, leases: 0, referrals: 0, Active: 0, 'In Escrow': 0, Closed: 0, 'Expired Contract': 0, Cancelled: 0 };
  var st = { closedCount: 0, sellerSides: 0, buyerSides: 0, sellerVolume: 0, buyerVolume: 0, combinedVolume: 0, leaseCount: 0, referralCount: 0 }, cut = daysAgo(365).slice(0, 10);
  list.forEach(function (t) {
    counts[{ listing: 'listings', purchase: 'purchases', lease_listing: 'leaseListings', lease: 'leases', referral: 'referrals' }[t.type]]++; counts[t.status]++;
    if (t.status === 'Closed' && String(t.closedAt).slice(0, 10) >= cut) {
      st.closedCount++; var p = num(t.intake.finalPrice || t.intake.purchasePrice);
      if (t.type === 'purchase') { if (t.side !== 'buyer') { st.sellerSides++; st.sellerVolume += p; } if (t.side !== 'seller') { st.buyerSides++; st.buyerVolume += p; } }
      else if (t.type === 'lease') st.leaseCount++; else if (t.type === 'referral') st.referralCount++;
    }
  });
  st.combinedVolume = st.sellerVolume + st.buyerVolume;
  var tx = list.slice().sort(function (a, c) { return (isFinal(a) ? 1 : 0) - (isFinal(c) ? 1 : 0) || String(c.updatedAt).localeCompare(String(a.updatedAt)); }).map(summary);
  var pr = 0, cr = 0;
  if (u.role === 'admin') { DB.items.forEach(function (i) { if (i.active && i.status === 'Pending') pr++; }); DB.txns.forEach(function (t) { if (t.cancelRequest && t.cancelRequest.state === 'pending') cr++; }); }
  return { scope: scope, counts: counts, stats: st, transactions: tx, pendingReview: pr, cancelRequests: cr, goals: scope === 'personal' ? { year: '2027', units: 12, volume: 10000000, closedUnits: 5, closedVolume: 4200000, unitsPct: 42, volumePct: 42, rank: 1, rankOf: 2 } : undefined };
};
A.search = function (b, u) {
  var q = String(b.q || '').toLowerCase().trim(); if (q.length < 2) return { results: [] };
  var terms = q.split(/\s+/);
  return { results: DB.txns.filter(function (t) {
    if (u.role !== 'admin' && t.agentId !== u.id) return false;
    var i = t.intake, hay = [t.id, t.address, t.city, t.zip, TYPE_LABELS[t.type], t.status, i.escrowNumber, i.mlsNumber, i.clientName, i.escrowCompany, names(i.sellers), names(i.buyers), names(i.landlords), names(i.tenants), (user(t.agentId) || {}).name].join(' ').toLowerCase();
    return terms.every(function (x) { return hay.indexOf(x) >= 0; });
  }).slice(0, 25).map(summary) };
};
function docOut(d, u) { return { id: d.id, itemId: d.itemId, name: d.name, mime: d.mime, size: d.size, pages: d.pages, kind: d.kind, sourceDocId: d.sourceDocId, pageRange: d.pageRange, status: d.status, uploadedBy: d.uploadedBy, uploadedAt: d.uploadedAt, reviewNote: d.reviewNote, reviewedAt: d.reviewedAt, removed: d.removed, removedAt: d.removedAt, removeReason: u.role === 'admin' ? d.removeReason : '', purgeStatus: u.role === 'admin' ? d.purgeStatus : '', uploadedByName: (user(d.uploadedBy) || {}).name }; }
A.getTransaction = function (b, u) {
  var t = access(u, b.id), items = itemsOf(t.id).filter(function (i) { return i.active || u.role === 'admin'; });
  return {
    txn: { id: t.id, type: t.type, typeLabel: TYPE_LABELS[t.type], side: t.side, status: t.status, agentId: t.agentId, agentName: (user(t.agentId) || {}).name, address: t.address, city: t.city, zip: t.zip, intake: t.intake, parentId: t.parentId, childId: t.childId, convertedFrom: t.convertedFrom,
      cancelRequest: t.cancelRequest, closeRequest: t.closeRequest || null, booksExcluded: t.booksExcluded === true || t.booksExcluded === '1', createdAt: t.createdAt, updatedAt: t.updatedAt, closedAt: t.closedAt, cancelledAt: t.cancelledAt, retentionUntil: t.retentionUntil, title: title(t), progress: progress(items), relistQuestion: relistQ(t), tcId: t.tcId || '', tcName: t.tcId ? ((user(t.tcId) || {}).name || '') : '' },
    items: items.map(function (i) { return { id: i.id, code: i.code, title: i.customTitle || i.title, baseTitle: i.title, customTitle: i.customTitle, forms: i.forms, phase: i.phase, req: i.req, misc: i.misc, cancel: i.cancel, active: i.active, status: i.status, reviewNote: i.reviewNote, reviewedAt: i.reviewedAt }; }),
    documents: DB.docs.filter(function (d) { return d.txnId === t.id && (!d.removed || u.role === 'admin'); }).map(function (d) { return docOut(d, u); }),
    notes: DB.notes.filter(function (n) { return n.txnId === t.id; }).map(function (n) { return { id: n.id, itemId: n.itemId, kind: n.kind, text: n.text, createdAt: n.createdAt, by: (user(n.userId) || {}).name }; }),
    activity: DB.audit.filter(function (a) { return a.txnId === t.id; }).slice(-60).reverse()
  };
};
function itemIn(t, id) { if (!id) return null; var i = DB.items.filter(function (x) { return x.id === id && x.txnId === t.id; })[0]; if (!i) Fail('Checklist item not found.'); return i; }
A.upload = function (b, u) {
  var t = access(u, b.txnId); if (isFinal(t) && u.role !== 'admin') Fail('This file is ' + t.status + '.');
  if (!b.base64) Fail('Empty file.'); var size = Math.floor(b.base64.length * 3 / 4); if (size > 20 * 1024 * 1024 && !b._large) Fail('File is larger than 20 MB.');
  var i = itemIn(t, b.itemId);
  if (i && (i.code === 'P_CDA_COMMISSION_DISBURSEMENT_' || i.code === 'CDA')) Fail('The signed CDA is filed from E-Sign. Upload it there instead of attaching a file to this checklist item.', 'CDA_UPLOAD');
  var d = addDoc(t, i, String(b.name || 'file').slice(0, 150), u.id, 'Pending', { mime: b.mime || 'application/octet-stream', size: size, b64: b.base64, kind: b.kind || 'file', sourceDocId: b.sourceDocId || '', pageRange: b.pageRange || '', pages: b.pages || '' });
  touch(t); audit(t.id, u.username, 'document_uploaded'); return { doc: docOut(d, u) };
};
var UP_CHUNK = 2560 * 1024, UP_LARGE_MAX = 150 * 1024 * 1024;
function upSess(id, u) { DB.uploads = DB.uploads || {}; var s = DB.uploads[id]; if (!s || s.userId !== u.id) Fail('Upload session not found. Try the upload again.', 'NOT_FOUND'); return s; }
A.uploadBegin = function (b, u) {
  var t = access(u, b.txnId); if (isFinal(t) && u.role !== 'admin') Fail('This file is ' + t.status + '.');
  var size = Number(b.size); if (!(size > 0)) Fail('Empty file.'); if (size > UP_LARGE_MAX) Fail('File is larger than 150 MB.');
  DB.uploads = DB.uploads || {};
  var id = nid('UP'); DB.uploads[id] = { id: id, userId: u.id, txnId: b.txnId, itemId: b.itemId || '', name: b.name, mime: 'application/pdf', size: size, pages: b.pages || '', kind: b.kind || 'file', sourceDocId: b.sourceDocId || '', pageRange: b.pageRange || '', miscTitle: b.miscTitle || '', parts: [], received: 0 };
  return { uploadId: id, chunkSize: UP_CHUNK, size: size };
};
A.uploadChunk = function (b, u) {
  var s = upSess(b.uploadId, u), offset = Number(b.offset), raw = String(b.base64 || ''), n = atob(raw).length;
  if (offset < s.received) return { uploadId: s.id, received: s.received, done: false };
  if (offset !== s.received) Fail('Upload chunk arrived out of order. Resume from ' + s.received + '.', 'UPLOAD_OFFSET');
  if (offset + n > s.size) Fail('Upload chunk is past the end of the file.');
  s.parts.push(raw); s.received += n; return { uploadId: s.id, received: s.received, done: s.received >= s.size };
};
A.uploadFinish = function (b, u) {
  var s = upSess(b.uploadId, u); if (s.received < s.size) Fail('The upload is incomplete (' + s.received + ' of ' + s.size + ' bytes).');
  var bin = s.parts.map(function (p) { return atob(p); }).join(''), b64 = btoa(bin);
  var out = A.upload({ txnId: s.txnId, itemId: s.itemId, name: s.name, mime: s.mime, base64: b64, kind: s.kind, pages: s.pages, sourceDocId: s.sourceDocId, pageRange: s.pageRange, miscTitle: s.miscTitle, _large: true }, u);
  var d = DB.docs.filter(function (x) { return x.id === out.doc.id; })[0]; if (d) { d.size = s.size; d.b64 = b64; out.doc.size = s.size; }
  delete DB.uploads[s.id]; return out;
};
A.uploadAbort = function (b, u) { try { upSess(b.uploadId, u); delete DB.uploads[b.uploadId]; } catch (e) { } return { aborted: true }; };
A.assignDocument = function (b, u) {
  var d = DB.docs.filter(function (x) { return x.id === b.docId && !x.removed; })[0]; if (!d) Fail('Document not found.');
  var t = access(u, d.txnId); if (isFinal(t) && u.role !== 'admin') Fail('This file is ' + t.status + '.');
  if (u.role !== 'admin' && d.itemId && d.status !== 'Pending') Fail('Reviewed documents can only be moved by an admin.');
  var old = d.itemId ? DB.items.filter(function (x) { return x.id === d.itemId; })[0] : null, tg = itemIn(t, b.itemId);
  if (tg && (tg.code === 'P_CDA_COMMISSION_DISBURSEMENT_' || tg.code === 'CDA')) Fail('The signed CDA is filed from E-Sign. Upload it there instead of attaching a file to this checklist item.', 'CDA_UPLOAD');
  Object.assign(d, { itemId: tg ? tg.id : '', status: tg ? 'Pending' : 'Stored', reviewNote: '', reviewedAt: '' });
  if (old) recompute(old); if (tg) recompute(tg); touch(t); audit(t.id, u.username, 'document_assigned'); return {};
};
A.renameMisc = function (b, u) { var i = DB.items.filter(function (x) { return x.id === b.itemId; })[0]; if (!i || !i.misc) Fail('Only Misc items can be renamed.'); access(u, i.txnId); i.customTitle = String(b.title || '').trim().slice(0, 80); return {}; };
A.addNote = function (b, u) { var t = access(u, b.txnId), x = String(b.text || '').trim(); if (!x) Fail('Write a note first.'); DB.notes.push({ id: nid('N'), txnId: t.id, itemId: b.itemId || '', userId: u.id, kind: 'note', text: x, createdAt: now() }); touch(t); return {}; };
A.resubmit = function (b, u) {
  var i = DB.items.filter(function (x) { return x.id === b.itemId; })[0]; if (!i) Fail('Item not found.'); var t = access(u, i.txnId);
  if (i.status !== 'Rejected') Fail('Only rejected items can be resubmitted.'); var x = String(b.note || '').trim(); if (!x) Fail('Add an explanation note for the reviewer.');
  DB.notes.push({ id: nid('N'), txnId: t.id, itemId: i.id, userId: u.id, kind: 'resubmit', text: x, createdAt: now() });
  docsOfItem(i.id).forEach(function (d) { if (d.status === 'Rejected') d.status = 'Pending'; }); recompute(i); touch(t); audit(t.id, u.username, 'item_resubmitted'); return {};
};
A.getFile = function (b, u) { var d = DB.docs.filter(function (x) { return x.id === b.docId; })[0]; if (!d || (d.removed && u.role !== 'admin')) Fail('Document not found.'); access(u, d.txnId); if ((d.size || 0) > 20 * 1024 * 1024) Fail('This file is too large to open in one piece.', 'FILE_CHUNKED'); return { name: d.name, mime: d.mime, base64: d.b64 }; };
A.getFileChunk = function (b, u) {
  var d = DB.docs.filter(function (x) { return x.id === b.docId; })[0]; if (!d || (d.removed && u.role !== 'admin')) Fail('Document not found.'); access(u, d.txnId);
  var bin = atob(d.b64 || ''), size = bin.length, offset = Number(b.offset || 0), length = Math.min(Number(b.length) || UP_CHUNK, UP_CHUNK);
  if (offset >= size) return { name: d.name, mime: d.mime, size: size, offset: offset, base64: '', done: true };
  var slice = bin.slice(offset, offset + length), out = '';
  for (var i = 0; i < slice.length; i++) out += slice.charAt(i);
  return { name: d.name, mime: d.mime, size: size, offset: offset, base64: btoa(out), done: offset + slice.length >= size };
};
A.reviewQueue = function (b, u) {
  needAdmin(u);
  var items = DB.items.filter(function (i) { return i.active && i.status === 'Pending'; }).map(function (i) {
    var t = txn(i.txnId), docs = docsOfItem(i.id);
    return { itemId: i.id, itemTitle: i.customTitle || i.title, forms: i.forms, txnId: t.id, txnTitle: title(t), typeLabel: TYPE_LABELS[t.type], agentName: (user(t.agentId) || {}).name,
      submittedAt: docs.reduce(function (m, d) { return d.uploadedAt > m ? d.uploadedAt : m; }, ''), docs: docs.map(function (d) { return { id: d.id, name: d.name, status: d.status, uploadedAt: d.uploadedAt, pageRange: d.pageRange, size: d.size }; }),
      notes: DB.notes.filter(function (n) { return n.itemId === i.id; }).slice(-5).map(function (n) { return { kind: n.kind, text: n.text, by: (user(n.userId) || {}).name, createdAt: n.createdAt }; }) };
  });
  var byTxn = {}, groups = [];
  items.forEach(function (it) {
    var g = byTxn[it.txnId];
    if (!g) {
      var t = txn(it.txnId);
      g = { txnId: it.txnId, txnTitle: it.txnTitle, typeLabel: it.typeLabel, agentName: it.agentName, tcName: t && t.tcId ? ((user(t.tcId) || {}).name || '') : '', newest: it.submittedAt || '', items: [] };
      byTxn[it.txnId] = g; groups.push(g);
    }
    if ((it.submittedAt || '') > g.newest) g.newest = it.submittedAt;
    g.items.push(it);
  });
  groups.sort(function (a, c) { return String(c.newest).localeCompare(String(a.newest)); });
  var cancels = DB.txns.filter(function (t) { return t.cancelRequest && t.cancelRequest.state === 'pending'; }).map(function (t) { return { txnId: t.id, title: title(t), typeLabel: TYPE_LABELS[t.type], side: t.side, agentName: (user(t.agentId) || {}).name, request: t.cancelRequest }; });
  var pendingTxn = {};
  items.forEach(function (it) { pendingTxn[it.txnId] = 1; });
  var closeRequests = DB.txns.filter(function (t) {
    if (t.closeRequest && t.closeRequest.state === 'pending') return true;
    if (t.status === 'Close Requested' || t.status === 'Closing Requested') return true;
    return t.status === 'Closed' && pendingTxn[t.id];
  }).map(function (t) {
    return { id: t.id, txnId: t.id, title: title(t), txnTitle: title(t), typeLabel: TYPE_LABELS[t.type], side: t.side, status: t.status, agentName: (user(t.agentId) || {}).name, address: t.address, city: t.city, zip: t.zip, intake: t.intake, closeRequest: t.closeRequest || null, progress: progress(itemsOf(t.id)) };
  });
  return { items: items, groups: groups, cancellations: cancels, closeRequests: closeRequests };
};
A.reviewItem = function (b, u) {
  needAdmin(u); var i = DB.items.filter(function (x) { return x.id === b.itemId; })[0]; if (!i) Fail('Item not found.');
  var dec = b.decision === 'approve' ? 'Approved' : b.decision === 'reject' ? 'Rejected' : Fail('Choose approve or reject.'), note = String(b.note || '').trim();
  if (dec === 'Rejected' && !note) Fail('Add a note explaining what to fix.');
  docsOfItem(i.id).forEach(function (d) { if (d.status === 'Pending') { d.status = dec; d.reviewNote = note; d.reviewedAt = now(); } });
  recompute(i); i.reviewNote = note; i.reviewedAt = now();
  if (note) DB.notes.push({ id: nid('N'), txnId: i.txnId, itemId: i.id, userId: u.id, kind: dec === 'Rejected' ? 'rejection' : 'approval', text: note, createdAt: now() });
  touch(txn(i.txnId)); audit(i.txnId, u.username, dec === 'Approved' ? 'item_approved' : 'item_rejected'); return {};
};
A.removeDocument = function (b, u) {
  needAdmin(u); var d = DB.docs.filter(function (x) { return x.id === b.docId && !x.removed; })[0]; if (!d) Fail('Document not found.');
  var r = String(b.reason || '').trim(); if (!r) Fail('Give a reason for removing this document.');
  Object.assign(d, { removed: true, removedBy: u.id, removedAt: now(), removeReason: r, purgeStatus: 'pending_enrique_approval' });
  if (d.itemId) recompute(DB.items.filter(function (x) { return x.id === d.itemId; })[0]); audit(d.txnId, u.username, 'document_removed'); return {};
};
A.restoreDocument = function (b, u) {
  needAdmin(u); var d = DB.docs.filter(function (x) { return x.id === b.docId && x.removed; })[0]; if (!d) Fail('Document not found.');
  Object.assign(d, { removed: false, removedAt: '', removeReason: '', purgeStatus: '' }); if (d.itemId) recompute(DB.items.filter(function (x) { return x.id === d.itemId; })[0]); audit(d.txnId, u.username, 'document_restored'); return {};
};
A.purgeQueue = function (b, u) { needAdmin(u); return { docs: DB.docs.filter(function (d) { return d.removed; }).map(function (d) { var t = txn(d.txnId); return { id: d.id, name: d.name, txnId: d.txnId, txnTitle: t.address || '', removedAt: d.removedAt, removedBy: (user(d.removedBy) || {}).name, reason: d.removeReason, retentionUntil: t.retentionUntil || '(open file)', purgeStatus: d.purgeStatus }; }) }; };
A.requestCancel = function (b, u) {
  var t = access(u, b.id); if (isFinal(t)) Fail('This file is ' + t.status + '.'); if (t.cancelRequest && t.cancelRequest.state === 'pending') Fail('A cancellation request is already pending.');
  var ci = itemsOf(t.id).filter(function (i) { return i.cancel && i.active; })[0];
  if (!ci || !docsOfItem(ci.id).length) Fail('Upload the signed ' + (ci ? ci.title : 'cancellation') + ' first.', 'CANCEL_DOC_REQUIRED');
  var relist = '';
  if (relistQ(t)) { if (b.relist !== true && b.relist !== false) Fail('Is the property going back on the market?', 'RELIST_REQUIRED'); relist = b.relist; }
  t.cancelRequest = { state: 'pending', requestedAt: now(), requestedBy: u.id, requestedByName: u.name, reason: String(b.reason || '').trim(), relist: relist };
  touch(t); audit(t.id, u.username, 'cancel_requested'); return {};
};
A.decideCancel = function (b, u) {
  needAdmin(u); var t = txn(b.id); if (!t || !t.cancelRequest || t.cancelRequest.state !== 'pending') Fail('No pending cancellation request.');
  var cr = t.cancelRequest; cr.decidedAt = now(); cr.decidedBy = u.name; cr.note = String(b.note || '');
  if (!b.approve) { cr.state = 'denied'; touch(t); audit(t.id, u.username, 'cancel_denied'); return {}; }
  cr.state = 'approved'; t.status = 'Cancelled'; t.cancelledAt = now(); t.retentionUntil = addYears(now(), 7); touch(t); audit(t.id, u.username, 'cancel_approved');
  var newId = '';
  if (cr.relist === true) {
    var nt = t.type === 'lease' ? 'lease_listing' : 'listing', intake = Object.assign({}, t.intake); intake.side = '';
    var n = mkTxn(nt, intake, t.agentId, { parentId: t.id }); t.childId = n.id; newId = n.id;
    var byCode = {}; itemsOf(n.id).forEach(function (i) { byCode[i.code] = i; });
    itemsOf(t.id).forEach(function (oi) { var ni = byCode[oi.code]; if (!ni || oi.cancel || (oi.phase !== 'listing' && oi.phase !== 'lease_listing')) return; docsOfItem(oi.id).forEach(function (d) { addDoc(n, ni, d.name, d.uploadedBy, d.status, { b64: d.b64, mime: d.mime, size: d.size }); }); });
    audit(n.id, u.username, 'relisted_from_cancellation');
  }
  return { relistedId: newId };
};
function booksReady(t) {
  if (!t || t.booksExcluded === true || t.booksExcluded === '1') return false;
  if (t.status !== 'Closed') return false;
  return /^\d{4}-\d{2}-\d{2}$/.test(String(t.closedAt || '').slice(0, 10)) && /^\d{4}-\d{2}-\d{2}$/.test(String(t.retentionUntil || '').slice(0, 10));
}
function canSetStatus(u, t) { return !!(u && t && (u.role === 'admin' || t.agentId === u.id || (u.role === 'tc' && t.tcId === u.id))); }
function applyClose(t, date, price) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) Fail('Enter the close of escrow date.');
  if (t.type === 'purchase') { var fp = num(price || (t.intake && t.intake.purchasePrice)); if (!fp) Fail('Enter the final sales price.'); t.intake.finalPrice = String(fp); }
  t.closedAt = date; t.retentionUntil = addYears(date, 7); t.status = 'Closed'; t.closeRequest = null;
}
function closeMoney(v) {
  var n = Number(String(v || '').replace(/[^0-9.]/g, ''));
  if (!(n > 0)) return '';
  return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function closeAddr(t) { return [t.address, [t.city, 'CA', t.zip].filter(Boolean).join(' ')].filter(Boolean).join(', '); }
function closeMail(kind, recipients, subject, html) {
  DB.closeMail = DB.closeMail || [];
  var seen = {}, to = [];
  recipients.forEach(function (em) {
    em = String(em || '').trim().toLowerCase();
    if (!em || seen[em]) return;
    seen[em] = 1; to.push(em);
    DB.closeMail.push({ kind: kind, to: em, subject: subject, html: html });
  });
  return { to: to, error: '', previewHtml: html };
}
function closeRequestMail(t, u) {
  var brokers = DB.users.filter(function (x) { return x.active && (x.role === 'admin' || x.owner); }).map(function (x) { return x.email; });
  var price = closeMoney(t.closeRequest && t.closeRequest.finalPrice);
  var html = '<h2>Close Requested</h2><p>' + closeAddr(t) + '</p><p>Requested by ' + (u.name || '') + '.</p><p>Close date ' + (t.closeRequest.closeDate || '') + (price ? '. Final price ' + price + '.' : '') + '</p><p><a class="btn">Approve Or Decline</a></p>';
  return closeMail('request', brokers, 'ENESMA Realty: Close Requested for ' + closeAddr(t), html);
}
function closePartyMail(t, kind, heading, extra) {
  var ids = [t.agentId, t.tcId, t.closeRequest && t.closeRequest.requestedBy];
  if (kind === 'congrats') ids = [t.agentId, t.tcId].concat(DB.users.filter(function (x) { return x.owner; }).map(function (x) { return x.id; }));
  var emails = [];
  ids.forEach(function (id) { var p = user(id); if (p && p.active && p.email) emails.push(p.email); });
  var html = '<h2>' + heading + '</h2><p>' + closeAddr(t) + '</p>' + (extra || '') + '<p><a class="btn">Open The Transaction</a></p>';
  return closeMail(kind, emails, 'ENESMA Realty: ' + heading + ' for ' + closeAddr(t), html);
}
A.setStatus = function (b, u) {
  var t = txn(b.id); if (!t) Fail('Transaction not found.');
  if (!canSetStatus(u, t)) Fail('You can’t change this file’s status.', 'FORBIDDEN');
  var s = String(b.status || '');
  if (['Active', 'In Escrow', 'Closed', 'Expired Contract'].indexOf(s) < 0) Fail(s === 'Cancelled' ? 'Use the cancellation request so the signed cancellation is on file.' : 'Unknown status.');
  if (s === 'Closed' && u.role !== 'admin') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.closeDate || '')) Fail('Enter the close of escrow date.');
    if (t.type === 'purchase' && !num(b.finalPrice || (t.intake && t.intake.purchasePrice))) Fail('Enter the final sales price.');
    var prior = t.status;
    t.closeRequest = { state: 'pending', closeDate: b.closeDate, finalPrice: String(b.finalPrice || ''), requestedBy: u.id, requestedByName: u.name, requestedAt: now() };
    touch(t); audit(t.id, u.username, 'close_requested');
    var asked = closeRequestMail(t, u);
    return { pendingClose: true, status: prior, emailedTo: asked.to, previewHtml: asked.previewHtml };
  }
  var mail = { to: [], previewHtml: '' };
  if (s === 'Closed') { applyClose(t, b.closeDate, b.finalPrice); mail = closePartyMail(t, 'congrats', 'Congratulations On Your Closing', '<p>This file is closed and archived.</p>'); }
  else if (s === 'Expired Contract') { t.status = s; t.closedAt = ''; t.retentionUntil = addYears((t.intake && t.intake.expirationDate) || now(), 7); t.closeRequest = null; }
  else { t.status = s; t.closedAt = ''; t.retentionUntil = ''; t.closeRequest = null; }
  touch(t); audit(t.id, u.username, 'status_changed');
  return { pendingClose: false, status: t.status, emailedTo: mail.to, previewHtml: mail.previewHtml };
};
A.approveClose = function (b, u) {
  needAdmin(u); var t = txn(b.id); if (!t || !t.closeRequest || t.closeRequest.state !== 'pending') Fail('No close is waiting for approval.');
  applyClose(t, t.closeRequest.closeDate, t.closeRequest.finalPrice); touch(t); audit(t.id, u.username, 'close_approved');
  var mail = closePartyMail(t, 'congrats', 'Congratulations On Your Closing', '<p>This file is closed and archived.</p>');
  return { status: t.status, closedAt: t.closedAt, retentionUntil: t.retentionUntil, emailedTo: mail.to, previewHtml: mail.previewHtml };
};
A.declineClose = function (b, u) {
  needAdmin(u); var t = txn(b.id); if (!t || !t.closeRequest || t.closeRequest.state !== 'pending') Fail('No close is waiting for approval.');
  var note = String(b.note || '').replace(/\s+/g, ' ').trim();
  if (!note) Fail('A note is required.', 'BAD_REQUEST');
  var kept = t.status;
  t.closeRequest.state = 'declined';
  t.closeRequest.note = note.slice(0, 1000);
  t.closeRequest.declinedBy = u.id;
  t.closeRequest.declinedByName = u.name;
  t.closeRequest.declinedAt = now();
  touch(t); audit(t.id, u.username, 'close_declined');
  var mail = closePartyMail(t, 'declined', 'Close Declined', '<p>' + note.slice(0, 1000) + '</p>');
  return { declined: true, status: kept, closeRequest: t.closeRequest, emailedTo: mail.to, previewHtml: mail.previewHtml };
};
/* ---- 1.6.0 E-Books (demo): same shapes and the same owner-only rule as EBooks.gs ---- */
var EBD = { cats: [], vendors: [], agents: {}, entries: [] };
(function () {
  var o = 0;
  [['income', ['Commission Income', 'Referral Income', 'Compliance Fee', 'Other Income']], ['expense', ['Agent Commission', 'Referral Fees Paid', 'Advertising & Marketing', 'MLS/Association Dues', 'E&O Insurance', 'Office/Rent', 'Software & Subscriptions', 'Licensing & Education', 'Auto', 'Meals', 'Professional Fees', 'Bank Fees', 'Utilities', 'Other Expense']]].forEach(function (g) {
    g[1].forEach(function (n) { EBD.cats.push({ id: 'EC' + (++o), type: g[0], name: n, archived: false, ord: o }); });
  });
  EBD.vendors.push({ id: 'EV1', name: 'Bright Signs Co.', email: 'hello@brightsigns.test', phone: '', address: '10 Main St, Riverside, CA 92501', tin: '', is1099: true, archived: false });
  EBD.vendors.push({ id: 'EV2', name: 'Inland MLS', email: '', phone: '', address: '', tin: '', is1099: false, archived: false });
  EBD.agents.U1 = { address: '', tin: '', splitPct: 90, capAmount: '', capNote: '' };
  EBD.agents.U2 = { address: '', tin: '', splitPct: 70, capAmount: '', capNote: '' };
  EBD.agents.U6gIZHfhfvzyi5I = { address: '', tin: '', splitPct: '', capAmount: '', capNote: '' };
  var y = new Date().getFullYear(), cat = function (n) { return ebCatByName(n).id; };
  [['expense', y + '-01-15', 450, 'Advertising & Marketing', 'vendor', 'EV1', 'Credit Card', 'Yard signs'], ['expense', y + '-02-01', 89.99, 'Software & Subscriptions', '', '', 'Credit Card', 'Transaction software'], ['expense', y + '-02-10', 320, 'MLS/Association Dues', 'vendor', 'EV2', 'ACH/Transfer', 'Quarterly dues'],
   ['income', y + '-03-05', 1500, 'Referral Income', '', '', 'Check', 'Referral from Phoenix office'], ['expense', y + '-03-20', 12600, 'Agent Commission', 'agent', 'U2', 'ACH/Transfer', 'Sample payout'], ['expense', y + '-04-02', 275, 'Advertising & Marketing', 'vendor', 'EV1', 'Check', 'Open house signs']].forEach(function (r, i) {
    EBD.entries.push({ id: 'EE' + (i + 1), type: r[0], date: r[1], amount: r[2], categoryId: cat(r[3]), payeeType: r[4], payeeId: r[5], payeeName: '', method: r[6], memo: r[7], txnId: '', source: 'manual', importKey: '', receipt: null, createdAt: now(), updatedAt: now(), deleted: false });
  });
})();
function ebCatByName(n) {
  var hit = EBD.cats.filter(function (c) { return c.name === n; })[0];
  if (!hit && (n === 'Agent Commission' || n === 'Agent Commission Payouts')) hit = EBD.cats.filter(function (c) { return c.name === 'Agent Commission' || c.name === 'Agent Commission Payouts'; })[0];
  if (!hit && (n === 'Compliance Fee' || n === 'Admin Fee' || n === 'Transaction/Admin Fees')) hit = EBD.cats.filter(function (c) { return c.name === 'Compliance Fee' || c.name === 'Admin Fee' || c.name === 'Transaction/Admin Fees'; })[0];
  return hit;
}
function ebGate(u) { if (!u || !u.owner || u.role !== 'admin') Fail('E-Books is only available to the owner.', 'FORBIDDEN'); }
function ebPName(e) { if (e.payeeType === 'agent') return (user(e.payeeId) || {}).name || ''; if (e.payeeType === 'vendor') return (EBD.vendors.filter(function (v) { return v.id === e.payeeId; })[0] || {}).name || ''; return e.payeeName || ''; }
function ebEOut(e) { return { id: e.id, type: e.type, date: e.date, amount: e.amount, categoryId: e.categoryId, payeeType: e.payeeType, payeeId: e.payeeId, payeeName: ebPName(e), method: e.method, memo: e.memo, txnId: e.txnId, source: e.source, importKey: e.importKey, receiptId: e.receipt ? '1' : '', receiptName: e.receipt ? e.receipt.name : '', createdAt: e.createdAt, updatedAt: e.updatedAt }; }
function ebLive() { return EBD.entries.filter(function (e) { return !e.deleted; }); }
function ebNum(v) { var n = parseFloat(String(v === undefined || v === null ? '' : v).replace(/[$,\s]/g, '')); return isNaN(n) ? NaN : Math.round(n * 100) / 100; }
function ebN0(v) { var n = parseFloat(String(v || '').replace(/[$,%\s]/g, '')); return isNaN(n) ? 0 : n; }
function ebGrossM(t) {
  if (window.TCCda && window.TCCda.headerFromTxn) return window.TCCda.grossOf(window.TCCda.headerFromTxn(t));
  var i = t.intake || {}, base = ebN0(i.finalPrice) || ebN0(i.purchasePrice) || ebN0(i.listPrice) || ebN0(i.monthlyRent), tot = 0;
  ['commission', 'listingCommission', 'buyerBrokerComp'].some(function (k) { if (i[k] === undefined || i[k] === '') return false; var v = ebN0(i[k]); tot = i[k + 'Type'] === 'amount' ? v : base * v / 100; return true; });
  return Math.round(tot * 100) / 100;
}
function ebTitle(t) { return [t.address, t.city].filter(Boolean).join(', ') || (t.intake && t.intake.clientName) || t.id; }
function ebTin(v) { var d = String(v || '').replace(/\D/g, ''); if (d && d.length !== 9) Fail('A TIN (SSN or EIN) has 9 digits.'); return d; }
function ebFmt(d) { return d ? d.slice(0, 3) + '-' + d.slice(3, 5) + '-' + d.slice(5) : ''; }
function capYearNow() { return window.TCCapYear ? window.TCCapYear.pacificYear() : new Date().getFullYear(); }
function capShown(p, year) {
  if (!window.TCCapYear) return p && p.capAmount !== undefined && p.capAmount !== '' ? p.capAmount : '';
  var cap = window.TCCapYear.capForYear(p || {}, year || capYearNow());
  return cap === '' ? '' : cap;
}
function capDeals() {
  return (DB.txns || []).map(function (t) {
    var rec = (DB.cda || {})[t.id], lines = rec && rec.executed && rec.executed.lines || [];
    var bro = 0; lines.forEach(function (l) { if (l && l.kind === 'brokerage') bro += Number(l.amount) || 0; });
    return { id: t.id, txnId: t.id, agentId: t.agentId, status: t.status, closedAt: t.closedAt, type: t.type, brokerage: bro };
  });
}
function ebAgentsOut() { return DB.users.map(function (x) { var p = EBD.agents[x.id] || {}; return { id: x.id, name: x.name, email: x.email, phone: x.phone || '', active: !!x.active, owner: !!x.owner, address: p.address || '', tinLast4: p.tin ? p.tin.slice(-4) : '', hasTin: !!p.tin, splitPct: p.splitPct === undefined || p.splitPct === '' ? '' : p.splitPct, capAmount: capShown(p), capNote: p.capNote || '', capAnnual: p.capAnnual || '', capFirstYear: p.capFirstYear || '', capProrate: p.capProrate || '', capJoinDate: p.capJoinDate || '' }; }); }
function ebVOut(v) { return { id: v.id, name: v.name, email: v.email, phone: v.phone, address: v.address, tinLast4: v.tin ? v.tin.slice(-4) : '', hasTin: !!v.tin, is1099: v.is1099, archived: v.archived }; }
A.ebLoad = function (b, u) {
  ebGate(u); cdaBackfillAdmin(); cdaBackfillApprovedIncome(); var keys = {}; ebLive().forEach(function (e) { if (e.importKey) keys[e.importKey] = 1; });
  var txns = DB.txns.filter(function (t) { return t.status === 'Closed'; }).map(function (t) { var rec = (DB.cda || {})[t.id]; var executed = rec && rec.executed; return { id: t.id, title: ebTitle(t), type: t.type, side: t.side, closedAt: String(t.closedAt || '').slice(0, 10), retentionUntil: String(t.retentionUntil || '').slice(0, 10), archived: booksReady(t), booksExcluded: t.booksExcluded === true || t.booksExcluded === '1', agentId: t.agentId, agentName: (user(t.agentId) || {}).name || '', gross: executed ? (window.TCCda ? window.TCCda.grossOf(executed.header || {}) : ebGrossM(t)) : ebGrossM(t), importedIncome: !!keys['txn:' + t.id + ':income'] || !!keys['cda:' + t.id + ':brokerage'], importedPayout: !!keys['txn:' + t.id + ':payout:' + t.agentId] || !!keys['cda:' + t.id + ':agent:' + t.agentId], cdaStatus: executed ? 'executed' : (rec && rec.cda ? rec.cda.status : ''), cdaExecuted: !!executed }; });
  return { categories: EBD.cats, vendors: EBD.vendors.map(ebVOut), agents: ebAgentsOut(), entries: ebLive().map(ebEOut), txns: txns, methods: ['Check', 'ACH/Transfer', 'Wire', 'Credit Card', 'Debit Card', 'Cash', 'Zelle', 'Escrow Disbursement', 'Other'], threshold: 600 };
};
A.ebSaveEntry = function (b, u) {
  ebGate(u); var p = b.entry || {}, type = p.type === 'income' || p.type === 'expense' ? p.type : Fail('Pick Income or Expense.');
  var amt = ebNum(p.amount); if (isNaN(amt) || amt <= 0) Fail('Enter an amount greater than $0.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(p.date || ''))) Fail('Enter a valid date.');
  var c = EBD.cats.filter(function (x) { return x.id === p.categoryId; })[0]; if (!c || c.type !== type) Fail('Pick a ' + type + ' category.');
  var f = { type: type, date: p.date, amount: amt, categoryId: c.id, payeeType: p.payeeType === 'agent' || p.payeeType === 'vendor' ? p.payeeType : '', payeeId: p.payeeId || '', payeeName: String(p.payeeName || '').trim().slice(0, 120), method: p.method || '', memo: String(p.memo || '').slice(0, 500), txnId: p.txnId || '', updatedAt: now() };
  if (!f.payeeType) f.payeeId = '';
  var e; if (p.id) { e = EBD.entries.filter(function (x) { return x.id === p.id && !x.deleted; })[0]; if (!e) Fail('Entry not found.'); Object.assign(e, f); }
  else { e = Object.assign({ id: nid('EE'), source: 'manual', importKey: '', receipt: null, createdAt: now(), deleted: false }, f); EBD.entries.push(e); }
  return { entry: ebEOut(e) };
};
A.ebDeleteEntry = function (b, u) { ebGate(u); var e = EBD.entries.filter(function (x) { return x.id === b.id && !x.deleted; })[0]; if (!e) Fail('Entry not found.'); e.deleted = true; return {}; };
A.ebUploadReceipt = function (b, u) { ebGate(u); var e = EBD.entries.filter(function (x) { return x.id === b.entryId; })[0]; if (!e) Fail('Entry not found.'); e.receipt = { name: e.date + ' ' + (ebPName(e) || e.type) + ' ' + b.name, mime: b.mime, b64: b.base64 }; return { entry: ebEOut(e) }; };
A.ebGetReceipt = function (b, u) { ebGate(u); var e = EBD.entries.filter(function (x) { return x.id === b.entryId; })[0]; if (!e || !e.receipt) Fail('No receipt on this entry.'); return { name: e.receipt.name, mime: e.receipt.mime, base64: e.receipt.b64 }; };
/* 1.6.1 My E-Books (agents): same isolation as the server, every call scoped to the signed-in user. */
var MEB_CATS = ['Auto/Mileage', 'Marketing', 'MLS/Dues', 'Licensing & Education', 'Phone', 'Meals', 'Supplies', 'Gifts', 'Other'];
var MEBX = [
  { id: 'AX1', agentId: 'U2', date: new Date().getFullYear() + '-02-03', amount: 182.4, category: 'Auto/Mileage', memo: '312 miles · Showings', receipt: null, deleted: false },
  { id: 'AX2', agentId: 'U2', date: new Date().getFullYear() + '-03-11', amount: 95, category: 'MLS/Dues', memo: 'Q1 MLS', receipt: null, deleted: false },
  { id: 'AX3', agentId: 'U3', date: new Date().getFullYear() + '-01-20', amount: 40, category: 'Phone', memo: 'Sample agent private', receipt: null, deleted: false }
];
function mebGate(u) { if (!u || !u.active || (u.role !== 'agent' && u.role !== 'admin')) Fail('My E-Books is for agents.', 'FORBIDDEN'); }
function mebMine(u, id) { var e = MEBX.filter(function (x) { return x.id === id && !x.deleted && x.agentId === u.id; })[0]; if (!e) Fail('Expense not found.', 'NOT_FOUND'); return e; }
function mebOut(e) { return { id: e.id, date: e.date, amount: e.amount, category: e.category, memo: e.memo, receipt: !!e.receipt, receiptName: e.receipt ? e.receipt.name : '' }; }
A.mebLoad = function (b, u) {
  mebGate(u); var prof = EBD.agents[u.id] || {}, split = prof.splitPct === undefined || prof.splitPct === '' ? null : Number(prof.splitPct);
  function postedAgent(t) { return ebLive().filter(function (e) { return e.importKey === 'cda:' + t.id + ':agent:' + u.id; })[0] || null; }
  function pendingAgent(t) { return DB.cdaPending.filter(function (p) { return p.status === 'pending' && p.op !== 'remove' && p.importKey === 'cda:' + t.id + ':agent:' + u.id; })[0] || null; }
  var com = DB.txns.filter(function (t) { return t.status === 'Closed' && (t.agentId === u.id || postedAgent(t) || pendingAgent(t)); }).map(function (t) {
    var posted = postedAgent(t);
    var oldPay = ebLive().filter(function (e) { return e.type === 'expense' && e.importKey === 'txn:' + t.id + ':payout:' + u.id; })[0];
    var pend = pendingAgent(t);
    var g = ebGrossM(t), amt = null, basis = 'pending';
    if (posted) { amt = posted.amount; basis = 'cda'; }
    else if (oldPay) { amt = oldPay.amount; basis = 'paid'; }
    else if (pend) { amt = Number(pend.amount) || 0; basis = 'cda_pending'; }
    else if (split !== null && g) { amt = Math.round(g * split) / 100; basis = 'split'; }
    if (posted && posted.payeeId && posted.payeeId !== u.id) amt = null;
    return { txnId: t.id, title: title(t), type: t.type, closedAt: String(t.closedAt || '').slice(0, 10), year: String(t.closedAt || '').slice(0, 4), amount: amt, basis: basis };
  });
  return { categories: MEB_CATS, commission: com, expenses: MEBX.filter(function (e) { return e.agentId === u.id && !e.deleted; }).map(mebOut).sort(function (a, c) { return String(c.date).localeCompare(String(a.date)); }) };
};
A.mebSaveExpense = function (b, u) {
  mebGate(u); var p = b.expense || {}, amt = Math.round(parseFloat(String(p.amount || '').replace(/[$,\s]/g, '')) * 100) / 100;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(p.date || ''))) Fail('Enter a valid date.'); if (!(amt > 0)) Fail('Enter an amount greater than $0.'); if (MEB_CATS.indexOf(p.category) < 0) Fail('Choose a category.');
  var v = { date: p.date, amount: amt, category: p.category, memo: String(p.memo || '').trim().slice(0, 300) }, e;
  if (p.id) { e = mebMine(u, p.id); Object.assign(e, v); } else { e = Object.assign({ id: nid('AX'), agentId: u.id, receipt: null, deleted: false }, v); MEBX.push(e); }
  return { expense: mebOut(e) };
};
A.mebDeleteExpense = function (b, u) { mebGate(u); mebMine(u, b.id).deleted = true; return {}; };
A.mebUploadReceipt = function (b, u) { mebGate(u); var e = mebMine(u, b.id); e.receipt = { name: e.date + ' ' + e.category + ' ' + b.name, mime: b.mime, b64: b.base64 }; return { expense: mebOut(e) }; };
A.mebGetReceipt = function (b, u) { mebGate(u); var e = mebMine(u, b.id); if (!e.receipt) Fail('No receipt on this expense.'); return { name: e.receipt.name, mime: e.receipt.mime, base64: e.receipt.b64 }; };
A.ebSaveCategory = function (b, u) {
  ebGate(u); var p = b.category || {}, name = String(p.name || '').trim().slice(0, 60); if (!name) Fail('Enter a category name.');
  var c = p.id ? EBD.cats.filter(function (x) { return x.id === p.id; })[0] : null; if (p.id && !c) Fail('Category not found.');
  var type = c ? c.type : (p.type === 'income' ? 'income' : 'expense');
  var dup = EBD.cats.filter(function (x) { return x.type === type && x.id !== p.id && x.name.toLowerCase() === name.toLowerCase(); })[0]; if (dup) Fail('There is already a ' + type + ' category named ' + dup.name + '.');
  if (c) { c.name = name; c.archived = !!p.archived; } else { c = { id: nid('EC'), type: type, name: name, archived: false, ord: EBD.cats.length + 1 }; EBD.cats.push(c); }
  return { category: c };
};
A.ebSaveVendor = function (b, u) {
  ebGate(u); var p = b.vendor || {}, name = String(p.name || '').trim(); if (!name) Fail('Enter the vendor name.');
  if (p.email && !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(p.email)) Fail('Enter a valid email or leave it blank.');
  var v = p.id ? EBD.vendors.filter(function (x) { return x.id === p.id; })[0] : null; if (p.id && !v) Fail('Vendor not found.');
  if (!v) { v = { id: nid('EV'), tin: '' }; EBD.vendors.push(v); }
  Object.assign(v, { name: name, email: p.email || '', phone: p.phone || '', address: p.address || '', is1099: !!p.is1099, archived: !!p.archived });
  if (p.tin) v.tin = ebTin(p.tin); if (p.clearTin) v.tin = '';
  return { vendor: ebVOut(v) };
};
A.ebSaveAgentProfile = function (b, u) {
  ebGate(u); var p = b.profile || {}, x = user(p.userId); if (!x) Fail('Agent not found.');
  var sp = p.splitPct === '' || p.splitPct === undefined ? '' : ebNum(p.splitPct); if (sp !== '' && (isNaN(sp) || sp < 0 || sp > 100)) Fail('The split is a percent from 0 to 100.');
  var a = EBD.agents[x.id] = EBD.agents[x.id] || { tin: '' }; a.address = p.address || ''; a.splitPct = sp;
  if (p.capAmount !== undefined) { var cap = p.capAmount === '' || p.capAmount == null ? '' : ebNum(p.capAmount); if (cap !== '' && (isNaN(cap) || cap < 0)) Fail('Cap is a dollar amount, or leave it blank.'); a.capAmount = cap; }
  if (p.capNote !== undefined) a.capNote = String(p.capNote || '').slice(0, 240);
  if (p.tin) a.tin = ebTin(p.tin); if (p.clearTin) a.tin = '';
  return { agent: ebAgentsOut().filter(function (ag) { return ag.id === x.id; })[0] };
};
function saveSplit(id, p) {
  var x = user(id); if (!x) Fail('Agent not found.');
  var sp = p.splitPct === '' || p.splitPct === undefined || p.splitPct === null ? '' : ebNum(p.splitPct);
  if (sp === '' || isNaN(sp) || sp < 0 || sp > 100) Fail('The split is a percent from 0 to 100.');
  var cap = p.capAmount === '' || p.capAmount == null ? '' : ebNum(p.capAmount);
  if (cap !== '' && (isNaN(cap) || cap < 0)) Fail('Cap is a dollar amount, or leave it blank.');
  var a = EBD.agents[x.id] = EBD.agents[x.id] || { tin: '' };
  a.splitPct = sp; a.capNote = String(p.capNote || '').slice(0, 240);
  if (a.capProrate === '1' && cap !== '' && window.TCCapYear) {
    a.capAnnual = cap;
    a.capFirstYear = window.TCCapYear.prorateCap(cap, a.capJoinDate);
    a.capAmount = window.TCCapYear.capForYear(a, window.TCCapYear.pacificYear());
  } else {
    a.capAmount = cap;
    if (cap !== '') { a.capAnnual = cap; a.capFirstYear = cap; }
  }
  return { id: x.id, splitPct: sp, capAmount: capShown(a), capNote: a.capNote };
}
A.setAgentSplit = function (b, u) { needAdmin(u); return saveSplit(b.userId, b); };
A.ebImport = function (b, u) {
  ebGate(u); var keys = {}; ebLive().forEach(function (e) { if (e.importKey) keys[e.importKey] = 1; });
  var cat = function (n) { return ebCatByName(n).id; }, added = 0, skipped = 0;
  (b.items || []).forEach(function (it) {
    var t = txn(it.txnId); if (!t || t.status !== 'Closed') { skipped++; return; }
    if (Object.keys(keys).some(function (k) { return k.indexOf('cda:' + t.id + ':') === 0; })) { skipped++; return; }
    var date = String(t.closedAt || now()).slice(0, 10), title = ebTitle(t);
    var add = function (key, type, c, amount, pt, pid, memo) { if (keys[key]) { skipped++; return; } var a = ebNum(amount); if (isNaN(a) || a <= 0) return; EBD.entries.push({ id: nid('EE'), type: type, date: date, amount: a, categoryId: c, payeeType: pt, payeeId: pid, payeeName: '', method: 'Escrow Disbursement', memo: memo, txnId: t.id, source: 'import', importKey: key, receipt: null, createdAt: now(), updatedAt: now(), deleted: false }); keys[key] = 1; added++; };
    if (it.gross !== undefined) add('txn:' + t.id + ':income', 'income', cat('Commission Income'), it.gross, '', '', 'Gross commission · ' + title);
    if (it.payout !== undefined && t.agentId) add('txn:' + t.id + ':payout:' + t.agentId, 'expense', cat('Agent Commission'), it.payout, 'agent', t.agentId, 'Agent commission payout · ' + title);
  });
  return { added: added, skipped: skipped };
};
A.eb1099 = function (b, u) {
  ebGate(u); var y = String(b.year || ''), tot = {};
  ebLive().forEach(function (e) { if (e.type !== 'expense' || !e.payeeId || e.date.slice(0, 4) !== y) return; var k = e.payeeType + ':' + e.payeeId; tot[k] = tot[k] || { total: 0, fromTxns: 0, count: 0 }; tot[k].total += e.amount; tot[k].count++; if (e.txnId) tot[k].fromTxns += e.amount; });
  var out = [];
  DB.users.forEach(function (x) { var t = tot['agent:' + x.id]; if (!t) return; var p = EBD.agents[x.id] || {}; out.push({ payeeType: 'agent', id: x.id, name: x.name, email: x.email, address: p.address || '', tin: ebFmt(p.tin), missingTin: !p.tin, total: Math.round(t.total * 100) / 100, fromTxns: t.fromTxns, count: t.count }); });
  EBD.vendors.forEach(function (v) { var t = tot['vendor:' + v.id]; if (!t || !v.is1099) return; out.push({ payeeType: 'vendor', id: v.id, name: v.name, email: v.email, address: v.address, tin: ebFmt(v.tin), missingTin: !v.tin, total: Math.round(t.total * 100) / 100, fromTxns: t.fromTxns, count: t.count }); });
  out.forEach(function (r) { r.over = r.total >= 600; }); out.sort(function (a, c) { return c.total - a.total; });
  return { year: y, threshold: 600, payees: out, payer: { name: 'ENESMA Realty', email: 'admin@demo.test' } };
};
/* ---- 1.7.1 CDA (demo): same action names as CDA-EBOOKS-API.md ---- */
DB.cda = {}; DB.cdaPending = [];
(function () {
  var t = DB.txns.filter(function (x) { return x.status === 'Closed' && x.address === '3021 Mission Inn Ave'; })[0];
  if (!t) return;
  var title = ebTitle(t);
  DB.cdaPending.push({ id: 'CPsampleB', txnId: t.id, title: title, version: 1, op: 'add', importKey: 'cda:' + t.id + ':brokerage', type: 'income', amount: 640, payeeName: 'ENESMA Realty', payeeType: '', payeeId: '', kind: 'brokerage', status: 'pending', memo: 'Brokerage commission · CDA v1' });
  DB.cdaPending.push({ id: 'CPsampleF', txnId: t.id, title: title, version: 1, op: 'add', importKey: 'cda:' + t.id + ':admin_fee', type: 'income', amount: 175, payeeName: 'ENESMA Realty', payeeType: '', payeeId: '', kind: 'admin_fee', status: 'pending', memo: 'Compliance fee · CDA v1' });
  DB.cdaPending.push({ id: 'CPsampleA', txnId: t.id, title: title, version: 1, op: 'add', importKey: 'cda:' + t.id + ':agent:U2', type: 'expense', amount: 2560, payeeName: 'Alex Rivera', payeeType: 'agent', payeeId: 'U2', kind: 'primary', status: 'pending', memo: 'Agent commission · CDA v1' });
})();
(function () {
  var t = mkTxn('purchase', { address: '17455 Marygold Ave', unit: '74', city: 'Bloomington', state: 'CA', zip: '92316', side: 'seller', contractDate: '2026-11-20', estCloseDate: '2026-12-18', purchasePrice: '535000', finalPrice: '535000', emdAmount: '10000', buyers: [P('Sample Buyer')], sellers: [P('Sample Seller')], otherAgentName: 'Sample Agent', otherAgentBrokerage: 'Sample Realty', escrowCompany: 'Inland Escrow', listingCommission: '5350', listingCommissionType: 'amount', commission: '5350', commissionType: 'amount' }, 'U6gIZHfhfvzyi5I', { status: 'Closed', closedAt: '2026-12-18', retentionUntil: addYears('2026-12-18', 7) });
  var header = { address: '17455 Marygold Ave', street: '17455 Marygold Ave', city: 'Bloomington', state: 'CA', zip: '92316', price: 535000, commission: 5350, commissionType: 'amount', totalGross: 5350, agentName: 'Lilia Amador', side: 'seller', type: 'purchase' };
  var lines = [
    { kind: 'brokerage', amount: 250, name: 'ENESMA Realty', agentId: '', note: '' },
    { kind: 'primary', amount: 4750, name: 'Lilia Amador', agentId: 'U6gIZHfhfvzyi5I', note: '' },
    { kind: 'admin_fee', amount: 350, name: 'ENESMA Realty', agentId: '', note: '' }
  ];
  var cda = { txnId: t.id, version: 1, status: 'executed', lines: lines, envelopeId: 'env-marygold', header: header, updatedAt: now() };
  DB.cda[t.id] = { cda: cda, executed: JSON.parse(JSON.stringify(cda)), versions: [{ version: 1, status: 'executed', at: now() }] };
  var cat = function (n) { return ebCatByName(n).id; };
  EBD.entries.push({ id: 'EEmaryInc', type: 'income', date: '2026-12-18', amount: 5000, categoryId: cat('Commission Income'), payeeType: '', payeeId: '', payeeName: 'ENESMA Realty', method: 'Escrow Disbursement', memo: 'Gross commission · Marygold', txnId: t.id, source: 'cda', importKey: 'cda:' + t.id + ':brokerage', receipt: null, createdAt: now(), updatedAt: now(), deleted: false });
  EBD.entries.push({ id: 'EEmaryFee', type: 'income', date: '2026-12-18', amount: 350, categoryId: cat('Compliance Fee'), payeeType: '', payeeId: '', payeeName: 'ENESMA Realty', method: 'Escrow Disbursement', memo: 'Compliance fee · Marygold', txnId: t.id, source: 'cda', importKey: 'cda:' + t.id + ':admin_fee', receipt: null, createdAt: now(), updatedAt: now(), deleted: false });
  EBD.entries.push({ id: 'EEmaryPay', type: 'expense', date: '2026-12-18', amount: 4750, categoryId: cat('Agent Commission'), payeeType: 'agent', payeeId: 'U6gIZHfhfvzyi5I', payeeName: 'Lilia Amador', method: 'Escrow Disbursement', memo: 'Agent commission · Marygold', txnId: t.id, source: 'cda', importKey: 'cda:' + t.id + ':agent:U6gIZHfhfvzyi5I', receipt: null, createdAt: now(), updatedAt: now(), deleted: false });
})();
function cdaAgentBrief() {
  return DB.users.filter(function (x) { return x.active && (x.role === 'agent' || x.role === 'admin'); }).map(function (x) { return { id: x.id, name: x.name }; });
}
function cdaAgentDetails(id) {
  var x = user(id); if (!x || !x.active) return null;
  var p = EBD.agents[x.id] || {}, addr = p.address || '';
  return { id: x.id, name: x.name, splitPct: p.splitPct === undefined || p.splitPct === '' ? '' : p.splitPct, capAmount: capShown(p), address: addr, mailTo: addr, w9Address: addr };
}
function cdaPayeeIds(t, rec) {
  var ids = {};
  if (t.agentId) ids[t.agentId] = 1;
  var lines = (rec && rec.cda && rec.cda.lines) || [];
  lines.forEach(function (l) { if (l && l.agentId) ids[l.agentId] = 1; });
  return Object.keys(ids);
}
function cdaAgents() { return cdaAgentBrief(); }
function cdaSplitNum(v) { if (v === '' || v == null) return null; var n = Number(v); return isFinite(n) ? n : null; }
function cdaApplyHeader(header, ov) {
  if (!ov) return header;
  var out = Object.assign({}, header, { overrides: ov });
  ['address', 'street', 'city', 'state', 'zip', 'price', 'commission', 'commissionType', 'totalGross', 'escrowNumber', 'escrowCompany', 'escrowOfficer', 'escrowEmail', 'agentName', 'side', 'date'].forEach(function (k) {
    if (ov[k] !== undefined && ov[k] !== null && ov[k] !== '') out[k] = ov[k];
  });
  return out;
}
function cdaPack(t, u) {
  var M = window.TCCda, base = M.headerFromTxn(Object.assign({}, t, { agentName: (user(t.agentId) || {}).name || '' }));
  var rec = DB.cda[t.id] || {};
  var ov = (rec.cda && rec.cda.overrides) || null;
  var header = cdaApplyHeader(base, ov);
  var details = {}, fileAgent = null;
  cdaPayeeIds(t, rec).forEach(function (id) { var d = cdaAgentDetails(id); if (d) { details[id] = d; if (id === t.agentId) fileAgent = d; } });
  var ag = fileAgent || cdaAgentDetails(t.agentId);
  var fee = ov && cdaSplitNum(ov.adminFee) != null ? ov.adminFee : M.ADMIN_FEE;
  if (ov && cdaSplitNum(ov.splitPct) != null) ag = Object.assign({}, ag || { id: t.agentId, name: header.agentName || '' }, { splitPct: Number(ov.splitPct), splitSource: 'override' });
  var sug = M.fallbackSuggest(header, ag, fee);
  var missing = sug.split == null;
  return {
    cda: rec.cda || null, executed: rec.executed || null, versions: rec.versions || [], header: header, suggested: sug.lines, adminFee: fee,
    agents: cdaAgentBrief(), agentDetails: details, fileAgent: fileAgent, escrowCheck: rec.escrowCheck || null, lineKinds: M.KINDS, eBooksKinds: M.EBOOKS_KINDS,
    splitMissing: missing, splitSource: missing ? 'missing' : (ag && ag.splitSource === 'override' ? 'override' : (sug.source || 'profile')),
    agentSplitPct: missing ? null : sug.split,
    capAmount: ov && ov.capAmount !== undefined && ov.capAmount !== null && ov.capAmount !== '' ? ov.capAmount : capShown(EBD.agents[t.agentId] || ag || {}, window.TCCapYear ? window.TCCapYear.txnYear(t) : ''),
    capYear: window.TCCapYear ? window.TCCapYear.txnYear(t) : '',
    capPaid: window.TCCapYear ? window.TCCapYear.capProgress(EBD.agents[t.agentId] || {}, window.TCCapYear.txnYear(t), capDeals().filter(function (d) { return d.agentId === t.agentId; }), t.id).paid : '',
    capReached: window.TCCapYear ? window.TCCapYear.capProgress(EBD.agents[t.agentId] || {}, window.TCCapYear.txnYear(t), capDeals().filter(function (d) { return d.agentId === t.agentId; }), t.id).reached : false,
    overrides: ov, canOverride: !!(u && u.role === 'admin')
  };
}
function cdaTxn(b, u) { return access(u, b.txnId); }
A.cdaGet = function (b, u) { return cdaPack(cdaTxn(b, u), u); };
A.cdaLookupAgent = function (b, u) {
  var t = cdaTxn(b, u);
  var id = String(b.userId || b.agentId || '');
  var d = cdaAgentDetails(id);
  if (!d) Fail('Agent not found.', 'NOT_FOUND');
  var allowed = {};
  cdaPayeeIds(t, DB.cda[t.id] || {}).forEach(function (x) { allowed[x] = 1; });
  var out = { id: d.id, name: d.name, splitPct: d.splitPct, capAmount: d.capAmount };
  if (allowed[d.id]) { out.address = d.address; out.mailTo = d.mailTo; out.w9Address = d.w9Address; }
  return { agent: out };
};
A.cdaSaveDraft = function (b, u) {
  var t = cdaTxn(b, u), rec = DB.cda[t.id] = DB.cda[t.id] || { versions: [] };
  if (rec.cda && (rec.cda.status === 'sent' || rec.cda.status === 'executed')) Fail('This CDA is out for signature or already signed. Choose Revise CDA first.', 'CONFLICT');
  if (b.overrides != null && !(u && u.role === 'admin')) Fail('Only an admin can override a CDA.', 'FORBIDDEN');
  var base = window.TCCda.headerFromTxn(Object.assign({}, t, { agentName: (user(t.agentId) || {}).name || '' }));
  var ov = b.overrides != null ? b.overrides : ((rec.cda && rec.cda.overrides) || null);
  var header = cdaApplyHeader(base, ov);
  var fee = ov && cdaSplitNum(ov.adminFee) != null ? ov.adminFee : window.TCCda.ADMIN_FEE;
  var version = rec.cda ? rec.cda.version : 1;
  rec.cda = { txnId: t.id, version: version || 1, status: 'draft', lines: window.TCCda.ensureSkeleton(b.lines || [], header, fee), envelopeId: '', reason: (rec.cda && rec.cda.reason) || '', updatedAt: now(), header: header };
  if (ov) rec.cda.overrides = ov;
  return { cda: rec.cda };
};
A.cdaMarkSent = function (b, u) {
  var t = cdaTxn(b, u), rec = DB.cda[t.id];
  if (!rec || !rec.cda || rec.cda.status !== 'draft') Fail(rec && rec.cda && rec.cda.status === 'sent' ? 'This CDA is already out for signature. Revise it to send again.' : 'Save a draft before sending.', rec && rec.cda && rec.cda.status === 'sent' ? 'CONFLICT' : 'ERR');
  if (b.overrides != null && !(u && u.role === 'admin')) Fail('Only an admin can override a CDA.', 'FORBIDDEN');
  if (b.overrides != null) {
    rec.cda.overrides = b.overrides;
    rec.cda.header = cdaApplyHeader(window.TCCda.headerFromTxn(Object.assign({}, t, { agentName: (user(t.agentId) || {}).name || '' })), b.overrides);
  }
  var ov = rec.cda.overrides || {}, profile = cdaAgentDetails(t.agentId);
  if (cdaSplitNum(ov.splitPct) == null && cdaSplitNum(profile && profile.splitPct) == null) Fail('Split is missing for this agent.', 'SPLIT_MISSING');
  var diff = window.TCCda.round2(window.TCCda.sumLines(rec.cda.lines) - window.TCCda.grossOf(rec.cda.header || cdaPack(t, u).header));
  if (diff !== 0 && !b.allowMismatch) Fail('The lines do not add up to total gross.', 'MISMATCH');
  if (!b.envelopeId) Fail('Missing envelope.');
  rec.cda.status = 'sent'; rec.cda.envelopeId = String(b.envelopeId); rec.cda.updatedAt = now();
  return { cda: rec.cda };
};
A.cdaRevise = function (b, u) {
  var t = cdaTxn(b, u), rec = DB.cda[t.id]; if (!rec || !rec.cda) Fail('Nothing to revise.');
  var reason = String(b.reason || '').trim(); if (!reason) Fail('Enter a reason.');
  rec.versions = rec.versions || [];
  rec.versions.push({ version: rec.cda.version, status: rec.cda.status === 'executed' || rec.cda.status === 'sent' ? (rec.cda.status === 'executed' ? 'superseded' : 'void') : rec.cda.status, at: now(), reason: reason });
  var prevOv = rec.cda.overrides;
  rec.cda = { txnId: t.id, version: (rec.cda.version || 1) + 1, status: 'draft', lines: rec.cda.lines, envelopeId: '', reason: reason, updatedAt: now(), header: rec.cda.header };
  if (prevOv) rec.cda.overrides = prevOv;
  return { cda: rec.cda };
};
function cdaQueue(t, lines) {
  if (!t || t.booksExcluded === true || t.booksExcluded === '1') return 0;
  var want = window.TCCda.booksLines(lines), title = ebTitle(t), keys = {};
  want.forEach(function (l) {
    if (l.kind === 'brokerage') keys['cda:' + t.id + ':brokerage'] = { type: 'income', amount: l.amount, payeeType: '', payeeId: '', payeeName: l.name || 'ENESMA Realty', kind: 'brokerage', memo: 'ENESMA commission · CDA' };
    else if (l.kind === 'admin_fee') keys['cda:' + t.id + ':admin_fee'] = { type: 'income', amount: l.amount, payeeType: '', payeeId: '', payeeName: l.name || 'ENESMA Realty', kind: 'admin_fee', memo: 'Compliance fee · CDA' };
    else keys['cda:' + t.id + ':agent:' + l.agentId] = { type: 'expense', amount: l.amount, payeeType: 'agent', payeeId: l.agentId, payeeName: l.name, kind: l.kind, memo: 'Agent commission · CDA' };
  });
  DB.cdaPending = DB.cdaPending.filter(function (p) { return p.txnId !== t.id; });
  var live = {}; ebLive().forEach(function (e) { if (e.importKey && e.importKey.indexOf('cda:' + t.id + ':') === 0) live[e.importKey] = e; });
  var n = 0;
  Object.keys(keys).forEach(function (k) {
    var spec = keys[k], op = live[k] ? (Math.abs(live[k].amount - spec.amount) < 0.001 ? '' : 'update') : 'add';
    if (!op) return; n++;
    DB.cdaPending.push(Object.assign({ id: nid('CP'), txnId: t.id, op: op, importKey: k, title: title, status: 'pending' }, spec));
  });
  Object.keys(live).forEach(function (k) { if (keys[k]) return; n++; DB.cdaPending.push({ id: nid('CP'), txnId: t.id, op: 'remove', importKey: k, title: title, amount: live[k].amount, payeeName: ebPName(live[k]), kind: '', status: 'pending', type: live[k].type, payeeType: live[k].payeeType, payeeId: live[k].payeeId, memo: live[k].memo }); });
  return n;
}
A.cdaOnSigned = function (b, u) {
  if (!u || u.role !== 'admin') Fail('Only the owner or an admin can file a signed CDA.', 'FORBIDDEN');
  var t = cdaTxn(b, u), rec = DB.cda[t.id]; if (!rec || !rec.cda) Fail('No CDA to file.');
  if (!b.base64) Fail('The signed PDF is missing.');
  var envId = String(b.envelopeId || '');
  if (rec.cda.status === 'executed' && rec.cda.signedDocId && (!envId || rec.cda.envelopeId === envId)) {
    var have = DB.docs.filter(function (d) { return d.id === rec.cda.signedDocId && !d.removed; })[0];
    if (have) return { cda: rec.cda, docId: have.id, itemStatus: 'Pending', queued: 0, already: true };
  }
  if (rec.cda.status !== 'sent' && rec.cda.status !== 'draft') Fail('No CDA waiting for signature.', 'CONFLICT');
  if (envId && rec.cda.envelopeId && rec.cda.envelopeId !== envId) Fail('Envelope does not match this CDA version.', 'CONFLICT');
  var header = cdaPack(t).header;
  rec.cda.status = 'executed'; rec.cda.updatedAt = now(); rec.cda.header = header; if (envId) rec.cda.envelopeId = envId;
  rec.executed = JSON.parse(JSON.stringify(rec.cda));
  rec.versions = rec.versions || []; rec.versions.push({ version: rec.cda.version, status: 'executed', at: now() });
  var item = itemsOf(t.id).filter(function (i) { return i.active && (i.code === 'P_CDA_COMMISSION_DISBURSEMENT_' || i.code === 'CDA'); })[0];
  var doc = addDoc(t, item, String(b.name || 'CDA-signed.pdf').slice(0, 150), u.id, 'Pending', { b64: b.base64 });
  rec.cda.signedDocId = doc.id;
  ebLive().forEach(function (e) { if (e.importKey && e.importKey.indexOf('txn:' + t.id + ':') === 0) e.deleted = true; });
  return { cda: rec.cda, docId: doc.id, itemStatus: item ? item.status : '', queued: cdaQueue(t, rec.cda.lines), already: false };
};
function cdaIncomeRow(i) { return i.type === 'income' || String(i.importKey || '').slice(-10) === ':brokerage'; }
function cdaBrokerageRow(i) { return String(i.importKey || '').slice(-10) === ':brokerage' || i.kind === 'brokerage'; }
function actualCloseDate(t) {
  if (!t || t.status !== 'Closed') return '';
  var d = String(t.closedAt || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '';
}
function cdaGrossCommission(txnId, brokerageAmt) {
  var rec = DB.cda[txnId], lines = rec && rec.executed && rec.executed.lines, bro = 0, agents = 0, seen = {};
  if (lines && window.TCCda && window.TCCda.booksLines) {
    window.TCCda.booksLines(lines).forEach(function (l) {
      if (l.kind === 'brokerage') bro = window.TCCda.round2(bro + l.amount);
      else if (l.kind !== 'admin_fee') agents = window.TCCda.round2(agents + l.amount);
    });
    if (bro > 0 || agents > 0) return window.TCCda.round2(bro + agents);
  }
  bro = window.TCCda ? window.TCCda.round2(window.TCCda.num(brokerageAmt)) : Math.round((Number(brokerageAmt) || 0) * 100) / 100;
  DB.cdaPending.forEach(function (p) {
    if (p.txnId !== txnId || p.payeeType !== 'agent' || p.op === 'remove') return;
    if (p.status === 'rejected' || p.status === 'superseded') return;
    var id = p.payeeId || p.importKey; if (seen[id]) return; seen[id] = 1;
    agents += Number(p.amount) || 0;
  });
  ebLive().forEach(function (e) {
    var key = String(e.importKey || '');
    if (key.indexOf('cda:' + txnId + ':agent:') !== 0) return;
    var id = e.payeeId || key.slice(key.lastIndexOf(':') + 1); if (seen[id]) return; seen[id] = 1;
    agents += Number(e.amount) || 0;
  });
  return Math.round((bro + agents) * 100) / 100;
}
function cdaPostAmount(i) { return cdaBrokerageRow(i) ? cdaGrossCommission(i.txnId, i.amount) : i.amount; }
function upsertCda(i, date, setDate) {
  var cat = function (n) { return ebCatByName(n).id; };
  var amount = cdaPostAmount(i);
  var live = ebLive().filter(function (e) { return e.importKey === i.importKey; })[0];
  if (i.op === 'remove') { if (live) live.deleted = true; }
  else if (live) { live.amount = amount; live.updatedAt = now(); if (setDate) live.date = date; }
  else EBD.entries.push({ id: nid('EE'), type: i.type, date: date, amount: amount, categoryId: cat(String(i.importKey || '').slice(-10) === ':admin_fee' || i.kind === 'admin_fee' ? 'Compliance Fee' : (i.type === 'income' ? 'Commission Income' : 'Agent Commission')), payeeType: i.payeeType || '', payeeId: i.payeeId || '', payeeName: i.payeeName || '', method: 'Escrow Disbursement', memo: i.memo || '', txnId: i.txnId, source: 'cda', importKey: i.importKey, receipt: null, createdAt: now(), updatedAt: now(), deleted: false });
  live = ebLive().filter(function (e) { return e.importKey === i.importKey; })[0];
  i.status = 'approved';
  i.entryId = live ? live.id : (i.entryId || '');
}
function cdaBackfillApprovedIncome() {
  var n = 0;
  DB.cdaPending.forEach(function (p) {
    if (p.status !== 'awaiting_deposit' || !cdaIncomeRow(p) || p.op === 'remove') return;
    var closeD = actualCloseDate(txn(p.txnId));
    if (!closeD || !booksReady(txn(p.txnId))) return;
    upsertCda(p, closeD, true); n++;
  });
  return n;
}
function cdaBackfillAdmin() {
  if (!window.TCCda) return 0;
  var n = 0;
  Object.keys(DB.cda || {}).forEach(function (txnId) {
    var rec = DB.cda[txnId], cur = rec && rec.executed, file = txn(txnId);
    if (!cur || cur.status !== 'executed' || (file && (file.booksExcluded === true || file.booksExcluded === '1'))) return;
    var amt = 0, name = 'ENESMA Realty';
    (cur.lines || []).forEach(function (l) {
      if (l.kind !== 'admin_fee') return;
      var a = window.TCCda.round2(window.TCCda.num(l.amount));
      if (!(a > 0)) return;
      amt = window.TCCda.round2(amt + a); if (l.name) name = l.name;
    });
    if (!(amt > 0)) return;
    var key = 'cda:' + txnId + ':admin_fee';
    if (DB.cdaPending.some(function (p) { return p.importKey === key && (!p.status || p.status === 'pending' || p.status === 'awaiting_deposit'); })) return;
    var posted = ebLive().filter(function (e) { return e.importKey === key; })[0];
    if (posted && Math.abs(posted.amount - amt) < 0.001) return;
    if (!posted && DB.cdaPending.some(function (p) { return p.importKey === key && p.status === 'rejected' && String(p.version) === String(cur.version || '') && Math.abs(Number(p.amount) - amt) < 0.001; })) return;
    var t = txn(txnId);
    DB.cdaPending.push({ id: nid('CP'), txnId: txnId, title: t ? ebTitle(t) : txnId, version: cur.version || 1, op: posted ? 'update' : 'add', importKey: key, type: 'income', amount: amt, payeeName: name, payeeType: '', payeeId: '', kind: 'admin_fee', status: 'pending', memo: 'Compliance fee · CDA' });
    n++;
  });
  return n;
}
A.ebCdaPending = function (b, u) { ebGate(u); cdaBackfillAdmin(); cdaBackfillApprovedIncome(); return { pending: DB.cdaPending.filter(function (p) { return (!p.status || p.status === 'pending') && booksReady(txn(p.txnId)); }) }; };
A.ebCdaDecide = function (b, u) {
  ebGate(u); var ids = b.ids || [], decision = b.decision === 'approve' || b.decision === 'reject' ? b.decision : Fail('Choose approve or reject.');
  var approved = 0, rejected = 0, awaiting = 0, missing = 0;
  ids.forEach(function (id) {
    var i = DB.cdaPending.filter(function (p) { return p.id === id && (!p.status || p.status === 'pending'); })[0]; if (!i || !booksReady(txn(i.txnId))) return;
    if (decision === 'reject') { rejected++; i.status = 'rejected'; return; }
    if (i.op === 'remove') { upsertCda(i, '', false); approved++; return; }
    var closeD = actualCloseDate(txn(i.txnId));
    if (!closeD) { missing++; return; }
    upsertCda(i, closeD, true); approved++;
  });
  return { approved: approved, rejected: rejected, awaitingDeposit: awaiting, missingCloseDate: missing };
};
A.ebConfirmEscrowCheck = function (b, u) {
  ebGate(u); var t = txn(b.txnId); if (!t) Fail('Transaction not found.'); if (t.status !== 'Closed') Fail('Confirm the escrow check on a closed file.');
  var rec = DB.cda[t.id]; if (!rec || !rec.executed) Fail('A fully signed CDA is required first.');
  var depositDate = String(b.depositDate || b.date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(depositDate)) Fail('Enter the date the check was deposited.');
  if (!String(b.checkNumber || '').trim()) Fail('Enter the check number.');
  var amount = ebNum(b.amount); if (!(amount > 0)) Fail('Enter the check amount.');
  var expected = window.TCCda.enesmaPayable(rec.executed.lines || []), difference = window.TCCda.round2(amount - expected), match = difference === 0;
  rec.escrowCheck = { date: depositDate, depositDate: depositDate, checkNumber: String(b.checkNumber).trim(), amount: amount, expected: expected, difference: difference, match: match, confirmedAt: now(), confirmedBy: u.id, locked: false };
  var incomePosted = false;
  if (match) {
    cdaBackfillApprovedIncome();
    [':brokerage', ':admin_fee'].forEach(function (suffix) {
      var live = ebLive().filter(function (e) { return e.importKey === 'cda:' + t.id + suffix; })[0];
      if (live) { live.date = depositDate; live.updatedAt = now(); incomePosted = true; }
    });
  }
  return { escrowCheck: rec.escrowCheck, incomePosted: incomePosted };
};
function cdaDepositExpected(t, rec) {
  var lines = rec && rec.executed && rec.executed.lines;
  if (lines && window.TCCda && window.TCCda.enesmaPayable) return window.TCCda.enesmaPayable(lines);
  return 0;
}
function cdaDepositOut(t, rec) {
  var i = t.intake || {}, chk = (rec && rec.escrowCheck) || null;
  return {
    txnId: t.id, closedAt: String(t.closedAt || '').slice(0, 10), expected: cdaDepositExpected(t, rec),
    address: t.address || i.address || '', unit: i.unit || '', city: t.city || i.city || '', state: i.state || t.state || '', zip: t.zip || i.zip || '',
    intake: { address: i.address || t.address || '', unit: i.unit || '', city: i.city || t.city || '', state: i.state || '', zip: i.zip || t.zip || '' },
    depositDate: chk ? String(chk.depositDate || chk.date || '') : '', checkNumber: chk ? String(chk.checkNumber || '') : '', amount: chk && chk.amount != null ? chk.amount : '', match: !!(chk && chk.match)
  };
}
A.ebDeposits = function (b, u) {
  ebGate(u); cdaBackfillAdmin(); cdaBackfillApprovedIncome();
  var pending = [], registered = [];
  DB.txns.forEach(function (t) {
    if (!booksReady(t)) return;
    var rec = DB.cda[t.id];
    if (!rec || !rec.executed) return;
    var row = cdaDepositOut(t, rec);
    if (row.depositDate) registered.push(row); else pending.push(row);
  });
  pending.sort(function (a, c) { return String(c.closedAt).localeCompare(String(a.closedAt)); });
  registered.sort(function (a, c) { return String(c.depositDate).localeCompare(String(a.depositDate)); });
  return { pending: pending, registered: registered.slice(0, 20) };
};
function crmGate(u) { if (!u || !u.active || (u.role !== 'admin' && u.role !== 'agent')) Fail('CRM is not available in this view.', 'FORBIDDEN'); }
var CRM_WS_NOW = 'personal';
function crmWsNorm(v) { var w = String(v || '').toLowerCase(); if (w === 'office' || w === 'recruiting') return w; if (w === 'brokerage') return 'office'; return 'personal'; }
function crmWsOf(row) { return crmWsNorm(row && row.workspace); }
function crmWsWant(b, u) {
  var raw = String((b && (b.workspace || b.crmWorkspace)) || '').toLowerCase();
  var bucket = String((b && (b.bucket || b.crmBucket)) || '').toLowerCase();
  var want = 'personal';
  if (raw === 'office' || raw === 'recruiting') want = raw;
  else if (raw === 'brokerage') want = bucket === 'recruiting' ? 'recruiting' : 'office';
  else if (bucket === 'office' || bucket === 'recruiting') want = bucket;
  if ((want === 'office' || want === 'recruiting') && (!u || u.role !== 'admin')) Fail('Brokerage CRM is admin only.', 'FORBIDDEN');
  return u && u.role === 'admin' ? want : 'personal';
}
function crmWsBegin(b, u) { CRM_WS_NOW = crmWsWant(b, u); return CRM_WS_NOW; }
function crmWsMatch(row) { return crmWsOf(row) === CRM_WS_NOW; }
function crmWsStamp(row) { if (row) row.workspace = CRM_WS_NOW === 'personal' ? '' : CRM_WS_NOW; return row; }
if (!DB.crmClients) {
  DB.crmClients = [
    { id: 'C1', ownerId: 'U1', firstName: 'Jordan', lastName: 'Hale', phone: '951-555-0142', email: 'jordan.hale.sample.client@example.test', address: '400 Sample St', type: 'buyer', source: 'Website', status: 'Active', tags: ['Sphere', 'Buyer lead', 'Follow up'], groups: ['G1'], txnIds: [], spouseFirstName: 'Avery', spouseLastName: 'Hale', spousePhone: '951-555-0148', spouseEmail: 'avery.hale.sample@example.test', deleted: false },
    { id: 'C2', ownerId: 'U2', firstName: 'Riley', lastName: 'Chen', phone: '951-555-0190', email: 'riley.chen.longname.client@example.test', address: '18 Sample Ave', type: 'seller', source: 'Referral', status: 'New Lead', tags: ['VIP', 'Listing soon'], groups: [], txnIds: [], deleted: false }
  ];
  DB.crmNotes = [
    { id: 'CN1', clientId: 'C1', userId: 'U1', text: 'Called Jordan about the sample listing. Left a message.', createdAt: daysAgo(2), deleted: false },
    { id: 'CN2', clientId: 'C2', userId: 'U2', text: 'Riley asked for a follow-up next week. Synthetic note only.', createdAt: daysAgo(1), deleted: false },
    { id: 'CN3', clientId: 'C2', userId: 'U1', text: 'Admin checked in on this sample client. Do not treat as a live record.', createdAt: daysAgo(0), deleted: false }
  ];
  DB.crmAudit = [];
}
function crmSee(u, c) { return !!(c && !c.deleted && crmWsMatch(c) && (u.role === 'admin' || c.ownerId === u.id) && (crmWsOf(c) === 'personal' || u.role === 'admin')); }
function crmClientOut(c) {
  var o = user(c.ownerId) || {};
  var bounced = !!c.emailBad && (!c.emailBadAddress || String(c.emailBadAddress).trim().toLowerCase() === String(c.email || '').trim().toLowerCase());
  var bits = window.TCCampHooks ? window.TCCampHooks.clientBits(c) : { language: c.language || '', campaignIds: [], campaignNames: [] };
  return { id: c.id, ownerId: c.ownerId, ownerName: o.name || '', firstName: c.firstName, lastName: c.lastName, phone: c.phone, email: c.email, emailBad: bounced, emailBadAddress: bounced ? (c.emailBadAddress || c.email || '') : '', address: c.address, city: c.city || '', type: c.type, source: c.source, status: c.status, tags: c.tags, groups: c.groups, txnIds: c.txnIds, spouseFirstName: c.spouseFirstName || '', spouseLastName: c.spouseLastName || '', spousePhone: c.spousePhone || '', spouseEmail: c.spouseEmail || '', language: bits.language || c.language || '', campaignIds: bits.campaignIds || [], campaignNames: bits.campaignNames || [], workspace: crmWsOf(c), createdAt: c.createdAt || daysAgo(3), updatedAt: c.updatedAt || daysAgo(1), nextDue: '' };
}
function crmNormHeader(label) {
  return String(label == null ? '' : label).toLowerCase().replace(/[_/]+/g, ' ').replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
}
function crmHeaderKey(label) {
  var s = crmNormHeader(label);
  var spouse = { 'spouse first name': 'spouseFirstName', 'spouse last name': 'spouseLastName', 'spouse phone': 'spousePhone', 'spouse email': 'spouseEmail', 'spouse partner first name': 'spouseFirstName', 'spouse partner last name': 'spouseLastName', 'spouse partner phone': 'spousePhone', 'spouse partner email': 'spouseEmail', 'partner first name': 'spouseFirstName', 'partner last name': 'spouseLastName', 'partner phone': 'spousePhone', 'partner email': 'spouseEmail' };
  if (spouse[s]) return spouse[s];
  return { 'first name': 'firstName', 'last name': 'lastName', 'full name': 'fullName', phone: 'phone', mobile: 'phone', email: 'email', 'e mail': 'email', address: 'address', 'client type': 'type', type: 'type', source: 'source', status: 'status', tags: 'tags', note: 'note', notes: 'note', language: 'language', 'primary language': 'language', 'preferred language': 'language', campaigns: 'campaigns', campaign: 'campaigns' }[s] || '';
}
function crmPhone(v) {
  var d = String(v == null ? '' : v).replace(/\D/g, '');
  if (d.charAt(0) === '1') d = d.slice(1);
  if (!d) return '';
  if (d.length !== 10) Fail('Phone must be a 10-digit number (000-000-0000).', 'BAD_REQUEST');
  return d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6);
}
function crmEmail(v) {
  var s = String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!s) return '';
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)) Fail('Email address is not valid.', 'BAD_REQUEST');
  return s;
}
function crmName(v) {
  var s = String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.length > 50) Fail('Spouse/Partner name must be 50 characters or fewer.', 'BAD_REQUEST');
  return s;
}
function crmParseCsv(text) {
  var rows = [], row = [], cur = '', q = false, i, c;
  var s = String(text == null ? '' : text).replace(/^\uFEFF/, '');
  for (i = 0; i < s.length; i++) {
    c = s.charAt(i);
    if (q) {
      if (c === '"') { if (s.charAt(i + 1) === '"') { cur += '"'; i++; } else q = false; }
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (c !== '\r') cur += c;
  }
  if (cur.length || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(function (r) { return r.some(function (cell) { return String(cell || '').trim(); }); });
}
function crmAutoMap(headers) {
  var mapping = {};
  headers.forEach(function (hd, i) {
    var key = crmHeaderKey(hd);
    if (key && mapping[key] === undefined) mapping[key] = i;
  });
  return mapping;
}
var CRM_IMPORT_FIELDS = [['firstName', 'First Name'], ['lastName', 'Last Name'], ['phone', 'Phone'], ['email', 'Email'], ['address', 'Address'], ['type', 'Client Type'], ['source', 'Source'], ['status', 'Status'], ['tags', 'Tags'], ['note', 'Note'], ['language', 'Primary Language'], ['campaigns', 'Campaigns'], ['spouseFirstName', 'Spouse/Partner First Name'], ['spouseLastName', 'Spouse/Partner Last Name'], ['spousePhone', 'Spouse/Partner Phone'], ['spouseEmail', 'Spouse/Partner Email']];
function crmApplySpouse(rec, src) {
  if (src.spouseFirstName !== undefined) rec.spouseFirstName = crmName(src.spouseFirstName);
  if (src.spouseLastName !== undefined) rec.spouseLastName = crmName(src.spouseLastName);
  if (src.spousePhone !== undefined) rec.spousePhone = crmPhone(src.spousePhone);
  if (src.spouseEmail !== undefined) rec.spouseEmail = crmEmail(src.spouseEmail);
}
function crmNoteOut(n, u) {
  var who = user(n.userId) || {};
  var can = u.role === 'admin' || n.userId === u.id;
  return { id: n.id, clientId: n.clientId, userId: n.userId, text: n.text, createdAt: n.createdAt, by: who.name || '', canDelete: can };
}
/* Groups are per user (owner). Admin: the agent picked in the Agent menu ('' = every agent). */
function crmGroupList() {
  if (!DB.crmGroups) DB.crmGroups = [{ id: 'G1', ownerId: 'U1', name: 'Sphere' }, { id: 'G2', ownerId: 'U1', name: 'Past Clients' }, { id: 'G3', ownerId: 'U2', name: 'QA Group' }];
  return DB.crmGroups.filter(function (g) { return !g.deleted; });
}
function crmGroupsOut(b, u) {
  var who = u.role === 'admin' ? (b && b.agentId !== undefined && b.agentId !== null ? String(b.agentId) : u.id) : u.id;
  return crmGroupList().filter(function (g) { return crmWsMatch(g) && (!who || g.ownerId === who); }).map(function (g) {
    return { id: g.id, ownerId: g.ownerId, name: g.name, ownerName: (user(g.ownerId) || {}).name || '', workspace: crmWsOf(g), count: DB.crmClients.filter(function (c) { return !c.deleted && crmWsMatch(c) && (c.groups || []).indexOf(g.id) >= 0; }).length };
  });
}
A.crmSaveGroup = function (b, u) {
  crmGate(u); crmWsBegin(b, u);
  var name = String(b.name || '').trim().slice(0, 40); if (!name) Fail('Name the group.');
  var g = b.id ? crmGroupList().filter(function (x) { return x.id === b.id; })[0] : null;
  if (b.id && (!g || !crmWsMatch(g) || (u.role !== 'admin' && g.ownerId !== u.id))) Fail('Group not found.', 'NOT_FOUND');
  var owner = g ? g.ownerId : (u.role === 'admin' && b.ownerId ? b.ownerId : u.id);
  if (crmGroupList().some(function (x) { return x.ownerId === owner && crmWsMatch(x) && x.name.toLowerCase() === name.toLowerCase() && (!g || x.id !== g.id); })) Fail('There is already a group called ' + name + '.');
  if (g) g.name = name; else { g = { id: nid('G'), ownerId: owner, name: name, workspace: CRM_WS_NOW === 'personal' ? '' : CRM_WS_NOW }; DB.crmGroups.push(g); }
  return { id: g.id, name: g.name, ownerId: g.ownerId, workspace: crmWsOf(g) };
};
A.crmDeleteGroup = function (b, u) {
  crmGate(u); crmWsBegin(b, u);
  var g = crmGroupList().filter(function (x) { return x.id === b.id; })[0];
  if (!g || !crmWsMatch(g) || (u.role !== 'admin' && g.ownerId !== u.id)) Fail('Group not found.', 'NOT_FOUND');
  g.deleted = true;
  return {};
};
A.crmBoot = function (b, u) {
  crmGate(u); crmWsBegin(b, u);
  if (CRM_WS_NOW !== 'personal') b.agentId = u.id;
  var clients = DB.crmClients.filter(function (c) { return crmSee(u, c); }).map(crmClientOut);
  var la = window.TCListingAlertApi ? window.TCListingAlertApi.getListingAlerts({}, u) : { favorites: [], sends: [] };
  clients.forEach(function (c) {
    var sig = window.TCListingAlerts ? window.TCListingAlerts.hotBuyerSignal(c.id, la.favorites, la.sends, new Date()) : { hot: false, hearts: 0, clicks: 0, tip: '' };
    c.hot = sig.hot; c.hotHearts = sig.hearts; c.hotClicks = sig.clicks; c.hotTip = sig.tip;
  });
  var sources = window.TCListingAlerts ? window.TCListingAlerts.leadSourceList(clients.map(function (c) { return c.source; })) : ['Website', 'Open House', 'SOLD.com', 'Referral', 'Sphere', 'Social Media', 'Other'];
  var res = { admin: u.role === 'admin', me: u.id, lendersReady: false, lenders: [], statuses: ['New Lead', 'Active', 'Under Contract', 'Closed', 'Past Client', 'Inactive'], types: { buyer: 'Buyer', seller: 'Seller', landlord: 'Landlord', tenant: 'Tenant' }, sources: sources, agents: DB.users.filter(function (x) { return (x.role === 'agent' || x.role === 'admin') && x.active; }).map(function (x) { return { id: x.id, name: x.name }; }), groups: crmGroupsOut(b, u), txns: [], reminders: [], clients: clients, emailCampaigns: [], workspace: CRM_WS_NOW, brokerage: CRM_WS_NOW !== 'personal' };
  if (window.TCCampHooks) window.TCCampHooks.decorateBoot(b, u, res);
  return res;
};
A.crmGetClient = function (b, u) {
  crmGate(u); crmWsBegin(b, u);
  var c = DB.crmClients.filter(function (x) { return x.id === b.id; })[0];
  if (!crmSee(u, c)) Fail('Client not found.', 'NOT_FOUND');
  var notes = DB.crmNotes.filter(function (n) { return n.clientId === c.id && !n.deleted; }).sort(function (a, d) { return String(d.createdAt).localeCompare(String(a.createdAt)); }).map(function (n) { return crmNoteOut(n, u); });
  var out = crmClientOut(c);
  var la = window.TCListingAlertApi ? window.TCListingAlertApi.getListingAlerts({ clientId: c.id }, u) : { favorites: [], sends: [] };
  var sig = window.TCListingAlerts ? window.TCListingAlerts.hotBuyerSignal(c.id, la.favorites, la.sends, new Date()) : { hot: false, hearts: 0, clicks: 0, tip: '' };
  out.hot = sig.hot; out.hotHearts = sig.hearts; out.hotClicks = sig.clicks; out.hotTip = sig.tip;
  return { client: out, notes: notes, txns: [], reminders: [], lender: null };
};
function crmLang(v) {
  if (window.TCCampLogic) return window.TCCampLogic.normLang(v);
  var s = String(v == null ? '' : v).trim().toLowerCase();
  return s === 'es' || s === 'spanish' || s === 'español' || s === 'espanol' ? 'es' : 'en';
}
function crmResolveCamps(ownerId, raw) {
  var parts = String(raw || '').split(/[;,|]/).map(function (s) { return s.trim(); }).filter(Boolean);
  var camps = (DB.camp && DB.camp.campaigns) || [];
  return parts.map(function (p) {
    var hit = camps.filter(function (c) { return c.ownerId === ownerId && !c.deleted && c.scope !== 'template' && crmWsOf(c) === CRM_WS_NOW && (c.id === p || String(c.name).toLowerCase() === p.toLowerCase() || c.templateKey === p); })[0];
    return hit ? hit.id : '';
  }).filter(Boolean);
}
A.crmSaveClient = function (b, u) {
  crmGate(u); crmWsBegin(b, u);
  var src = b.client || {};
  var phone = crmPhone(src.phone), email = crmEmail(src.email);
  if (!String(src.firstName || '').trim() && !String(src.lastName || '').trim()) Fail('Enter a first or last name.');
  if (!src.type) Fail('Choose a client type.');
  var rec = b.id ? DB.crmClients.filter(function (x) { return x.id === b.id; })[0] : null;
  if (b.id && !crmSee(u, rec)) Fail('Client not found.', 'NOT_FOUND');
  var isNew = !rec, prevLang = rec ? rec.language || '' : '', prevStatus = rec ? rec.status || '' : '';
  if (!rec) {
    rec = { id: nid('C'), ownerId: CRM_WS_NOW !== 'personal' ? u.id : (u.role === 'admin' && b.ownerId ? b.ownerId : u.id), tags: [], groups: [], txnIds: [], deleted: false, createdAt: now(), workspace: CRM_WS_NOW === 'personal' ? '' : CRM_WS_NOW };
    DB.crmClients.push(rec);
  } else if ((u.role !== 'admin' && rec.ownerId !== u.id) || !crmWsMatch(rec)) Fail('Client not found.', 'NOT_FOUND');
  rec.firstName = String(src.firstName || '').trim();
  rec.lastName = String(src.lastName || '').trim();
  rec.phone = phone; rec.email = email; rec.address = String(src.address || '').trim();
  rec.type = src.type; rec.status = src.status || 'New Lead'; rec.source = src.source || '';
  if (src.language !== undefined || src.primaryLanguage !== undefined || src.preferredLanguage !== undefined) rec.language = crmLang(src.language !== undefined ? src.language : (src.primaryLanguage !== undefined ? src.primaryLanguage : src.preferredLanguage));
  if (Array.isArray(src.groups)) rec.groups = src.groups.filter(function (id, i, all) { return all.indexOf(id) === i && crmGroupList().some(function (g) { return g.id === id && g.ownerId === rec.ownerId && crmWsMatch(g); }); });   // many groups, owner's own only
  rec.updatedAt = now();
  crmApplySpouse(rec, src);
  if (window.TCCampHooks) window.TCCampHooks.afterSave(rec, { isNew: isNew, prevLang: prevLang, prevStatus: prevStatus, explicit: src.campaigns !== undefined || src.campaignIds !== undefined, campaignIds: src.campaigns || src.campaignIds || [], language: rec.language });
  return { id: rec.id, client: crmClientOut(rec) };
};
A.crmDeleteClient = function (b, u) {
  crmGate(u); crmWsBegin(b, u);
  var rec = DB.crmClients.filter(function (x) { return x.id === b.id; })[0];
  if (!crmSee(u, rec)) Fail('Client not found.', 'NOT_FOUND');
  if (u.role !== 'admin' && rec.ownerId !== u.id) Fail('Client not found.', 'NOT_FOUND');
  rec.deleted = true; rec.updatedAt = now();
  if (window.TCCampHooks) window.TCCampHooks.onDelete(rec);
  return {};
};
A.crmImportPreview = function (b, u) {
  crmGate(u); crmWsBegin(b, u);
  var table = crmParseCsv(b.csv);
  if (!table.length) Fail('That CSV has no rows.');
  var headers = table[0];
  var explicit = b.mapping && Object.keys(b.mapping).length;
  var mapping = explicit ? b.mapping : crmAutoMap(headers);
  var labels = {}, fields = CRM_IMPORT_FIELDS.map(function (f) { labels[f[0]] = f[1]; return f[0]; });
  var rows = [], counts = { 'new': 0, duplicate: 0, invalid: 0 };
  table.slice(1).forEach(function (row, i) {
    var cell = function (k) { var idx = mapping[k]; return idx === undefined || idx === '' ? '' : String(row[idx] == null ? '' : row[idx]).trim(); };
    var errors = [];
    var first = cell('firstName'), last = cell('lastName'), full = cell('fullName');
    if (!first && !last && full) { var p = full.split(/\s+/); first = p[0] || ''; last = p.slice(1).join(' '); }
    try { crmPhone(cell('phone')); } catch (e) { errors.push(e.message); }
    try { crmEmail(cell('email')); } catch (e) { errors.push(e.message); }
    ['spouseFirstName', 'spouseLastName', 'spousePhone', 'spouseEmail'].forEach(function (k) {
      if (mapping[k] === undefined || mapping[k] === '') return;
      try { if (k.indexOf('Phone') >= 0) crmPhone(cell(k)); else if (k.indexOf('Email') >= 0) crmEmail(cell(k)); else crmName(cell(k)); }
      catch (e) { errors.push(labels[k] + ': ' + e.message); }
    });
    if (!first && !last) errors.push('A name is required.');
    var state = errors.length ? 'invalid' : 'new';
    counts[state]++;
    rows.push({ n: i + 2, name: [first, last].filter(Boolean).join(' '), state: state, phone: cell('phone'), email: cell('email'), status: cell('status'), errors: errors, warnings: [] });
  });
  return { headers: headers, fields: fields, labels: labels, mapping: mapping, rows: rows, counts: counts, total: rows.length, named: mapping.firstName !== undefined || mapping.lastName !== undefined || mapping.fullName !== undefined };
};
A.crmImportCommit = function (b, u) {
  crmGate(u); crmWsBegin(b, u);
  var preview = A.crmImportPreview(b, u);
  var table = crmParseCsv(b.csv), ownerId = CRM_WS_NOW !== 'personal' ? u.id : (u.role === 'admin' && b.ownerId ? b.ownerId : u.id);
  var created = 0, invalid = preview.counts.invalid;
  preview.rows.forEach(function (r) {
    if (r.state !== 'new') return;
    var row = table[r.n - 1] || [], cell = function (k) { var idx = preview.mapping[k]; return idx === undefined || idx === '' ? '' : row[idx]; };
    var rec = { id: nid('C'), ownerId: ownerId, firstName: '', lastName: '', phone: crmPhone(cell('phone')), email: crmEmail(cell('email')), address: String(cell('address') || '').trim(), type: 'buyer', status: 'New Lead', source: '', tags: [], groups: [], txnIds: [], deleted: false, createdAt: now(), workspace: CRM_WS_NOW === 'personal' ? '' : CRM_WS_NOW };
    var name = r.name.split(/\s+/); rec.firstName = name[0] || ''; rec.lastName = name.slice(1).join(' ');
    if (preview.mapping.language !== undefined && String(cell('language') || '').trim()) rec.language = crmLang(cell('language'));
    crmApplySpouse(rec, { spouseFirstName: cell('spouseFirstName'), spouseLastName: cell('spouseLastName'), spousePhone: cell('spousePhone'), spouseEmail: cell('spouseEmail') });
    DB.crmClients.push(rec); created++;
    var named = preview.mapping.campaigns !== undefined && String(cell('campaigns') || '').trim();
    if (window.TCCampHooks) window.TCCampHooks.afterSave(rec, { isNew: true, prevLang: '', explicit: !!named, campaignIds: named ? crmResolveCamps(ownerId, cell('campaigns')) : [], language: rec.language });
  });
  return { created: created, merged: 0, skipped: 0, invalid: invalid, lendersAdded: 0 };
};
function crmCsvCell(v) { var s = String(v == null ? '' : v); if (/^[=+\-@]/.test(s)) s = "'" + s; if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"'; return s; }
A.crmImportAgents = function (b, u) {
  crmGate(u); crmWsBegin(b, u);
  if (u.role !== 'admin') Fail('Brokerage CRM is admin only.', 'FORBIDDEN');
  if (CRM_WS_NOW !== 'office') Fail('Switch to Office Roster first.', 'BAD_REQUEST');
  var have = {};
  DB.crmClients.forEach(function (c) {
    if (c.deleted || crmWsOf(c) !== 'office') return;
    var em = String(c.email || '').trim().toLowerCase();
    if (em) have[em] = 1;
  });
  var added = 0, skipped = 0;
  DB.users.forEach(function (x) {
    if (!x.active || x.id === u.id || (x.role !== 'agent' && x.role !== 'team_leader')) { skipped++; return; }
    var email = String(x.email || '').trim(), key = email.toLowerCase();
    if (key && have[key]) { skipped++; return; }
    DB.crmClients.push({ id: nid('C'), ownerId: u.id, firstName: x.firstName || '', lastName: x.lastName || '', phone: x.phone || '', email: email, type: 'buyer', status: 'Active', source: 'ENESMA', tags: ['ENESMA Agent'], groups: [], txnIds: [], deleted: false, createdAt: now(), workspace: 'office' });
    if (key) have[key] = 1;
    added++;
  });
  return { added: added, skipped: skipped };
};
A.crmExport = function (b, u) {
  crmGate(u); crmWsBegin(b, u);
  var ownerId = CRM_WS_NOW !== 'personal' ? u.id : (u.role === 'admin' ? String(b.agentId || '') : u.id);
  var list = DB.crmClients.filter(function (c) { return crmSee(u, c) && (!ownerId || c.ownerId === ownerId); });
  var headers = ['First Name', 'Last Name', 'Phone', 'Email', 'Primary Language', 'Campaigns', 'Spouse/Partner First Name', 'Spouse/Partner Last Name', 'Spouse/Partner Phone', 'Spouse/Partner Email'];
  var lines = [headers.join(',')].concat(list.map(function (c) {
    var bits = window.TCCampHooks ? window.TCCampHooks.clientBits(c) : { campaignNames: [], language: c.language || '' };
    var lang = (bits.language || c.language) === 'es' ? 'Spanish' : 'English';
    return [c.firstName, c.lastName, c.phone, c.email, lang, (bits.campaignNames || []).join('; '), c.spouseFirstName || '', c.spouseLastName || '', c.spousePhone || '', c.spouseEmail || ''].map(crmCsvCell).join(',');
  }));
  return { fileName: 'clients.csv', csv: lines.join('\r\n'), count: list.length };
};
A.crmAddNote = function (b, u) {
  crmGate(u); crmWsBegin(b, u);
  var c = DB.crmClients.filter(function (x) { return x.id === b.clientId; })[0];
  if (!crmSee(u, c)) Fail('Client not found.', 'NOT_FOUND');
  var text = String(b.text || '').trim();
  if (!text) Fail('Write a note first.');
  var n = { id: nid('CN'), clientId: c.id, userId: u.id, text: text.slice(0, 5000), createdAt: now(), deleted: false };
  DB.crmNotes.push(n);
  return { note: crmNoteOut(n, u) };
};
A.crmDeleteNote = function (b, u) {
  crmGate(u); crmWsBegin(b, u);
  var id = String(b.id || b.noteId || '');
  var n = DB.crmNotes.filter(function (x) { return x.id === id && !x.deleted; })[0];
  if (!n) Fail('Note not found.', 'NOT_FOUND');
  var c = DB.crmClients.filter(function (x) { return x.id === n.clientId; })[0];
  if (!crmSee(u, c)) Fail('Note not found.', 'NOT_FOUND');
  if (u.role !== 'admin' && n.userId !== u.id) Fail('You can only delete notes you wrote.', 'FORBIDDEN');
  n.deleted = true; n.deletedBy = u.id; n.deletedAt = now();
  DB.crmAudit.push({ action: 'crm_note_deleted', noteId: n.id, clientId: n.clientId, userId: u.id, at: n.deletedAt, text: String(n.text).slice(0, 200) });
  return {};
};
/* Same rule as Messaging.gs msgDeleteItem: the client's owner or an admin; the row is removed for good. */
A.msgDeleteItem = function (b, u) {
  crmGate(u); crmWsBegin(b, u);
  var id = String(b.id || '');
  if (b.kind === 'note') {
    var n = DB.crmNotes.filter(function (x) { return x.id === id; })[0];
    var c = n && DB.crmClients.filter(function (x) { return x.id === n.clientId; })[0];
    if (!n || !c || (u.role !== 'admin' && c.ownerId !== u.id)) Fail('Note not found.', 'NOT_FOUND');
    DB.crmNotes = DB.crmNotes.filter(function (x) { return x.id !== id; });
    return {};
  }
  var st = msgStore(), l = (st.logs || []).filter(function (x) { return x.id === id; })[0];
  var lc = l && DB.crmClients.filter(function (x) { return x.id === l.clientId; })[0];
  if (!l || (u.role !== 'admin' && !(lc ? lc.ownerId === u.id : l.userId === u.id))) Fail('Message not found.', 'NOT_FOUND');
  st.logs = st.logs.filter(function (x) { return x.id !== id; });
  return {};
};
if (!DB.crmClients.some(function (c) { return c.id === 'M1'; })) {
  DB.crmClients.push(
    { id: 'M1', ownerId: 'U1', firstName: 'Sam', lastName: 'Sample', phone: '951-555-0160', email: 'sam.sample.client@example.test', address: '10 Sample Ln, Rialto, CA 92376', type: 'buyer', source: 'Sphere', status: 'Active', tags: ['VIP'], groups: ['G1'], txnIds: [], deleted: false },
    { id: 'M2', ownerId: 'U1', firstName: 'Pat', lastName: 'Sample', phone: '', email: 'pat.sample.client@example.test', emailBad: true, emailBadAddress: 'pat.sample.client@example.test', address: '12 Sample Ln, Fontana, CA 92335', type: 'seller', source: 'Referral', status: 'Past Client', tags: [], groups: ['G2'], txnIds: [], deleted: false },
    { id: 'M3', ownerId: 'U1', firstName: 'Dana', lastName: 'Sample', phone: '951-555-0162', email: '', address: '14 Sample Ln', type: 'buyer', source: 'Open House', status: 'New Lead', tags: [], groups: [], txnIds: [], deleted: false }
  );
}
function msgStore() {
  if (DB.msg) return DB.msg;
  DB.msg = { phases: { native: true, bulk: true, twilio: true, email: true }, extras: {}, connectors: [], secrets: {}, templates: [], campaigns: [], recipients: [], logs: [], suppression: [] };
  DB.msg.extras.C1 = { company: 'Hale Homes', smsConsent: 'yes', emailConsent: 'yes', smsSource: 'agent', smsAt: daysAgo(3), emailSource: 'agent', emailAt: daysAgo(3), smsOptOut: false, emailOptOut: false };
  DB.msg.extras.M1 = { company: '', smsConsent: 'yes', emailConsent: 'yes', smsOptOut: false, emailOptOut: false };
  DB.msg.extras.M2 = { company: 'Sample Co', smsConsent: 'unknown', emailConsent: 'yes', smsOptOut: false, emailOptOut: false };
  DB.msg.extras.M3 = { company: '', smsConsent: 'yes', emailConsent: 'unknown', smsOptOut: true, emailOptOut: false };
  DB.msg.logs.push(
    { id: 'ML1', userId: 'U1', clientId: 'C1', campaignId: '', channel: 'sms', method: 'native_device', address: '+19515550142', subject: '', body: 'Hi Jordan, this is Enrique. Checking in on your search.', status: 'user_confirmed_sent', createdAt: daysAgo(2), sentAt: daysAgo(2) },
    { id: 'ML2', userId: 'U1', clientId: 'C1', campaignId: '', channel: 'email', method: 'email_connector', address: 'jordan.hale.sample.client@example.test', subject: 'Quick update for Jordan', body: 'Hi Jordan, here is a short note about your search.', status: 'sent', createdAt: daysAgo(1), sentAt: daysAgo(1) }
  );
  DB.msg.suppression.push({ id: 'MS1', userId: 'U1', channel: 'sms', address: '+19515550162', reason: 'manual_opt_out', createdAt: daysAgo(1) });
  DB.msg.connectors.push({ id: 'MXDEMO', userId: 'U1', channel: 'email', enabled: true, sender: 'admin@demo.test', label: 'Demo mailbox', status: 'saved', config: { fromName: 'ENESMA Demo', dailyCap: 100, gapSec: 0 }, deleted: false });
  DB.msg.secrets.MXDEMO = 'demo-app-password';
  DB.msg.templates.push({ id: 'MT1', userId: 'U1', channel: 'sms', name: 'Hello', subject: '', body: 'Hi {{first_name}}, this is Enrique with ENESMA Realty.', createdAt: daysAgo(4), updatedAt: daysAgo(4) });
  /* Demo sample of the company set (full set: messaging-backend seedCompanyMessaging). */
  DB.msg.templates = DB.msg.templates.concat([{"id":"MTC1","userId":"company","scope":"company","lang":"en","key":"lead_intro_sms_en","category":"Leads","channel":"sms","name":"New lead intro","subject":"","body":"Hi {{first_name}}, this is {{agent_name}}, a local real estate agent. Thanks for reaching out! When is a good time for a quick call about your plans? Reply STOP to opt out."},{"id":"MTC2","userId":"company","scope":"company","lang":"es","key":"lead_intro_sms_es","category":"Prospectos","channel":"sms","name":"Presentación a prospecto","subject":"","body":"Hola {{first_name}}, soy {{agent_name}}, agente de bienes raíces de la zona. ¡Gracias por comunicarse! ¿Cuándo le queda bien una llamada breve para hablar de sus planes? Responda STOP para no recibir mensajes."},{"id":"MTC3","userId":"company","scope":"company","lang":"en","key":"lead_intro_email_en","category":"Leads","channel":"email","name":"New lead intro","subject":"Nice to meet you, {{first_name}}","body":"Hi {{first_name}},\n\nThank you for reaching out. I'm {{agent_name}}, and I would be glad to help with your real estate plans, whether you are buying, selling, or just starting to look.\n\nTo point you in the right direction, it helps to know a few things:\n- What area are you interested in?\n- What timeline do you have in mind?\n- What matters most to you in your next move?\n\nYou can reply to this email, or call or text me at {{agent_phone}}. I look forward to hearing from you.\n\nBest regards,"},{"id":"MTC4","userId":"company","scope":"company","lang":"es","key":"lead_intro_email_es","category":"Prospectos","channel":"email","name":"Presentación a prospecto","subject":"Mucho gusto, {{first_name}}","body":"Hola {{first_name}}:\n\nGracias por comunicarse conmigo. Soy {{agent_name}} y con gusto le ayudo con sus planes de bienes raíces, ya sea que quiera comprar, vender o apenas esté empezando a buscar.\n\nPara orientarle mejor, me ayudaría saber:\n- ¿Qué zona le interesa?\n- ¿Para cuándo piensa hacer el cambio?\n- ¿Qué es lo más importante para usted en su próxima casa?\n\nPuede responder a este correo, o llamarme o mandarme un texto al {{agent_phone}}. Quedo a sus órdenes.\n\nSaludos cordiales,"},{"id":"MTC5","userId":"company","scope":"company","lang":"en","key":"follow_up_sms_en","category":"Leads","channel":"sms","name":"Follow-up, no answer","subject":"","body":"Hi {{first_name}}, I tried reaching you earlier and wanted to follow up. Is there a better time to talk? I'm happy to help whenever you're ready. {{signature}}"},{"id":"MTC6","userId":"company","scope":"company","lang":"es","key":"follow_up_sms_es","category":"Prospectos","channel":"sms","name":"Seguimiento, sin respuesta","subject":"","body":"Hola {{first_name}}, intenté comunicarme con usted y quería darle seguimiento. ¿Hay un mejor horario para hablar? Con gusto le ayudo cuando usted guste. {{signature}}"},{"id":"MTC7","userId":"company","scope":"company","lang":"en","key":"buyer_d0_sms_en","category":"Campaign · New buyer","channel":"sms","name":"Day 0 · Welcome text","subject":"","body":"Hi {{first_name}}, this is {{agent_name}}, a local real estate agent. Thanks for your interest in buying a home! What area and price range do you have in mind? Reply STOP to opt out."},{"id":"MTC8","userId":"company","scope":"company","lang":"en","key":"buyer_d0_email_en","category":"Campaign · New buyer","channel":"email","name":"Day 0 · Welcome email","subject":"Let's find your next home, {{first_name}}","body":"Hi {{first_name}},\n\nThank you for reaching out about buying a home. I'm {{agent_name}}, and I'm glad to help.\n\nHere is how I work with buyers:\n1. A short call to learn what you need and your timeline.\n2. Pre-approval with a lender of your choice, so you know your budget.\n3. Alerts for new listings that match what you want.\n4. Tours, and a strong, well-prepared offer when the right home comes along.\n\nReply with a good time for a quick call, or call or text me at {{agent_phone}}.\n\nBest regards,"},{"id":"MTC9","userId":"company","scope":"company","lang":"en","key":"buyer_d2_sms_en","category":"Campaign · New buyer","channel":"sms","name":"Day 2 · Listing alerts","subject":"","body":"Hi {{first_name}}, following up on your home search. Would you like me to set up alerts for new listings that match what you want? {{signature}}"},{"id":"MTC10","userId":"company","scope":"company","lang":"en","key":"buyer_d4_email_en","category":"Campaign · New buyer","channel":"email","name":"Day 4 · What matters most","subject":"What matters most in your next home?","body":"Hi {{first_name}},\n\nEvery buyer is different, so I'd like to understand what you are looking for. When you have a minute, reply with your answers:\n- How many bedrooms and bathrooms do you need?\n- Which areas are you considering, and how long of a commute works for you?\n- What are your must-haves, and what would be nice to have?\n- When would you ideally like to move?\n\nWith this, I can send you homes that truly fit and save you time.\n\nBest regards,"},{"id":"MTC11","userId":"company","scope":"company","lang":"en","key":"buyer_d7_sms_en","category":"Campaign · New buyer","channel":"sms","name":"Day 7 · Pre-approval","subject":"","body":"Hi {{first_name}}, have you had a chance to talk with a lender about pre-approval? It helps you shop with confidence. I can share a few lenders to compare if you'd like. {{signature}}"},{"id":"MTC12","userId":"company","scope":"company","lang":"en","key":"buyer_d10_email_en","category":"Campaign · New buyer","channel":"email","name":"Day 10 · Here when you're ready","subject":"I'm here when you're ready","body":"Hi {{first_name}},\n\nWhether you plan to buy next month or next year, I'm here to help at your pace.\n\nIn the meantime, I'm happy to:\n- Send you new listings in the areas you like.\n- Answer questions about the buying process, costs, or timing.\n- Connect you with a lender to review your options.\n\nJust reply to this email whenever you are ready to take the next step.\n\nBest regards,"},{"id":"MTC13","userId":"company","scope":"company","lang":"en","key":"oh_invite_email_en","category":"Campaign · Open house invite","channel":"email","name":"Invite email (6 days before)","subject":"You're invited: Open house at {{property_address}}","body":"Hi {{first_name}},\n\nI'm hosting an open house at {{property_address}} on {{open_house_date}}, {{open_house_time}}, and I would love for you to stop by.\n\nWhether you are thinking about a move, curious about home values nearby, or simply want to see the home, everyone is welcome. Feel free to bring a friend or neighbor.\n\nHope to see you there,\n"},{"id":"MTC14","userId":"company","scope":"company","lang":"es","key":"oh_invite_email_es","category":"Campaña · Invitación open house","channel":"email","name":"Invitación por correo (6 días antes)","subject":"Le invito: Open house en {{property_address}}","body":"Hola {{first_name}}:\n\nVoy a tener un open house en {{property_address}} el {{open_house_date}}, {{open_house_time}}, y me encantaría que pasara a visitarnos.\n\nYa sea que esté pensando en mudarse, tenga curiosidad por saber cuánto valen las casas cerca, o simplemente quiera conocer la casa, todos son bienvenidos. Puede venir con un amigo o vecino.\n\nEspero verle ahí,\n"},{"id":"MTC15","userId":"company","scope":"company","lang":"en","key":"oh_invite_sms_en","category":"Campaign · Open house invite","channel":"sms","name":"Invite text (5 days before)","subject":"","body":"Hi {{first_name}}, it's {{agent_name}}. I'm hosting an open house at {{property_address}} on {{open_house_date}}, {{open_house_time}}. I'd love for you to stop by! Reply STOP to opt out."},{"id":"MTC16","userId":"company","scope":"company","lang":"es","key":"oh_invite_sms_es","category":"Campaña · Invitación open house","channel":"sms","name":"Invitación por texto (5 días antes)","subject":"","body":"Hola {{first_name}}, soy {{agent_name}}. Tendré un open house en {{property_address}} el {{open_house_date}}, {{open_house_time}}. ¡Me encantaría que pasara! Responda STOP para no recibir mensajes."},{"id":"MTC17","userId":"company","scope":"company","lang":"en","key":"oh_reminder_sms_en","category":"Campaign · Open house invite","channel":"sms","name":"Reminder text (day before)","subject":"","body":"Hi {{first_name}}, a friendly reminder: Open house tomorrow at {{property_address}}, {{open_house_time}}. Hope to see you there! {{signature}}"},{"id":"MTC18","userId":"company","scope":"company","lang":"es","key":"oh_reminder_sms_es","category":"Campaña · Invitación open house","channel":"sms","name":"Recordatorio por texto (un día antes)","subject":"","body":"Hola {{first_name}}, le recuerdo que mañana es el open house en {{property_address}}, {{open_house_time}}. ¡Espero verle ahí! {{signature}}"},{"id":"MTC19","userId":"company","scope":"company","lang":"en","key":"ohf_d0_sms_en","category":"Campaign · Open house follow-up","channel":"sms","name":"Same day · Thank-you text","subject":"","body":"Hi {{first_name}}, this is {{agent_name}}. Thank you for visiting the open house at {{property_address}} today! Any questions about the home? Reply STOP to opt out."},{"id":"MTC20","userId":"company","scope":"company","lang":"es","key":"ohf_d0_sms_es","category":"Campaña · Seguimiento open house","channel":"sms","name":"Mismo día · Texto de agradecimiento","subject":"","body":"Hola {{first_name}}, soy {{agent_name}}. ¡Gracias por visitar el open house en {{property_address}} hoy! ¿Tiene alguna pregunta sobre la casa? Responda STOP para no recibir mensajes."},{"id":"MTC21","userId":"company","scope":"company","lang":"en","key":"ohf_d1_email_en","category":"Campaign · Open house follow-up","channel":"email","name":"Day 1 · Property details","subject":"Thank you for visiting {{property_address}}","body":"Hi {{first_name}},\n\nThank you for stopping by the open house at {{property_address}}. I hope you enjoyed seeing the home.\n\nIf you would like the full property details, recent sales nearby, or a private showing, just reply to this email.\n\nA few questions that help me help you:\n- What did you like most about the home?\n- Is there anything you would want to know more about?\n- Are you thinking of buying, selling, or both?\n\nIf you are already working with an agent, please feel free to share this information with them.\n\nBest regards,"},{"id":"MTC22","userId":"company","scope":"company","lang":"es","key":"ohf_d1_email_es","category":"Campaña · Seguimiento open house","channel":"email","name":"Día 1 · Detalles de la casa","subject":"Gracias por visitar {{property_address}}","body":"Hola {{first_name}}:\n\nGracias por visitar el open house en {{property_address}}. Espero que le haya gustado la casa.\n\nSi quiere todos los detalles de la propiedad, las ventas recientes cercanas o una visita privada, solo responda a este correo.\n\nAlgunas preguntas que me ayudan a orientarle mejor:\n- ¿Qué fue lo que más le gustó de la casa?\n- ¿Hay algo sobre lo que quisiera más información?\n- ¿Está pensando en comprar, vender o las dos cosas?\n\nSi ya trabaja con un agente, con toda confianza compártale esta información.\n\nSaludos cordiales,"},{"id":"MTC23","userId":"company","scope":"company","lang":"en","key":"ohf_d3_sms_en","category":"Campaign · Open house follow-up","channel":"sms","name":"Day 3 · Check-in text","subject":"","body":"Hi {{first_name}}, checking in after the open house at {{property_address}}. Would you like to see it again or look at similar homes? {{signature}}"},{"id":"MTC24","userId":"company","scope":"company","lang":"es","key":"ohf_d3_sms_es","category":"Campaña · Seguimiento open house","channel":"sms","name":"Día 3 · Texto de seguimiento","subject":"","body":"Hola {{first_name}}, le doy seguimiento después del open house en {{property_address}}. ¿Le gustaría verla otra vez o ver casas similares? {{signature}}"},{"id":"MTC25","userId":"company","scope":"company","lang":"en","key":"ohf_d7_email_en","category":"Campaign · Open house follow-up","channel":"email","name":"Day 7 · Similar homes","subject":"Other homes you might like","body":"Hi {{first_name}},\n\nIf {{property_address}} was not quite the right fit, I would be glad to send you other homes with similar features and price.\n\nJust reply with what you liked about it and anything you would change, such as size, area, or budget, and I'll put together a short list for you.\n\nBest regards,"},{"id":"MTC26","userId":"company","scope":"company","lang":"es","key":"ohf_d7_email_es","category":"Campaña · Seguimiento open house","channel":"email","name":"Día 7 · Casas similares","subject":"Otras casas que le pueden gustar","body":"Hola {{first_name}}:\n\nSi {{property_address}} no era exactamente lo que busca, con gusto le envío otras casas con características y precio similares.\n\nSolo respóndame qué le gustó de esa casa y qué cambiaría, por ejemplo el tamaño, la zona o el presupuesto, y le preparo una lista corta.\n\nSaludos cordiales,"},{"id":"MTC27","userId":"company","scope":"company","lang":"en","key":"ohf_d14_email_en","category":"Campaign · Open house follow-up","channel":"email","name":"Day 14 · Staying in touch","subject":"Staying in touch","body":"Hi {{first_name}},\n\nThank you again for visiting my open house at {{property_address}}. I'll stay in touch with occasional market updates and homes that may interest you.\n\nWhenever you have a question about buying, selling, or the market, just reply to this email. If you'd rather not receive these emails, you can unsubscribe anytime with the link below.\n\nBest regards,"},{"id":"MTC28","userId":"company","scope":"company","lang":"es","key":"ohf_d14_email_es","category":"Campaña · Seguimiento open house","channel":"email","name":"Día 14 · Seguimos en contacto","subject":"Seguimos en contacto","body":"Hola {{first_name}}:\n\nGracias de nuevo por visitar mi open house en {{property_address}}. Seguiré en contacto con actualizaciones del mercado de vez en cuando y casas que le puedan interesar.\n\nCuando tenga una pregunta sobre comprar, vender o el mercado, solo responda a este correo. Si prefiere no recibir estos correos, puede darse de baja cuando guste con el enlace de abajo.\n\nSaludos cordiales,"}]);
  DB.msg.blueprints = [{"id":"MB1","scope":"company","key":"new_buyer_en","lang":"en","name":"New buyer lead","description":"10 days · 3 texts, 3 emails. Welcome, listing alerts, needs, pre-approval, soft close.","anchor":"start","steps":[{"day":0,"channel":"sms","template":"buyer_d0_sms_en"},{"day":0,"channel":"email","template":"buyer_d0_email_en"},{"day":2,"channel":"sms","template":"buyer_d2_sms_en"},{"day":4,"channel":"email","template":"buyer_d4_email_en"},{"day":7,"channel":"sms","template":"buyer_d7_sms_en"},{"day":10,"channel":"email","template":"buyer_d10_email_en"}]},{"id":"MB2","scope":"company","key":"open_house_invite_en","lang":"en","name":"Open house invite","description":"Neighbors and sphere · Email 6 days before, text 5 days before, reminder text the day before.","anchor":"event","steps":[{"day":-6,"channel":"email","template":"oh_invite_email_en"},{"day":-5,"channel":"sms","template":"oh_invite_sms_en"},{"day":-1,"channel":"sms","template":"oh_reminder_sms_en"}]},{"id":"MB3","scope":"company","key":"open_house_invite_es","lang":"es","name":"Invitación a open house","description":"Vecinos y conocidos · Correo 6 días antes, texto 5 días antes, recordatorio un día antes.","anchor":"event","steps":[{"day":-6,"channel":"email","template":"oh_invite_email_es"},{"day":-5,"channel":"sms","template":"oh_invite_sms_es"},{"day":-1,"channel":"sms","template":"oh_reminder_sms_es"}]},{"id":"MB4","scope":"company","key":"open_house_follow_up_en","lang":"en","name":"Open house follow-up","description":"Sign-ins · Thank-you text same day, details email day 1, text day 3, similar homes day 7, nurture handoff day 14.","anchor":"event","steps":[{"day":0,"channel":"sms","template":"ohf_d0_sms_en"},{"day":1,"channel":"email","template":"ohf_d1_email_en"},{"day":3,"channel":"sms","template":"ohf_d3_sms_en"},{"day":7,"channel":"email","template":"ohf_d7_email_en"},{"day":14,"channel":"email","template":"ohf_d14_email_en"}]},{"id":"MB5","scope":"company","key":"open_house_follow_up_es","lang":"es","name":"Seguimiento de open house","description":"Visitantes · Texto de agradecimiento el mismo día, correo día 1, texto día 3, casas similares día 7, seguimiento día 14.","anchor":"event","steps":[{"day":0,"channel":"sms","template":"ohf_d0_sms_es"},{"day":1,"channel":"email","template":"ohf_d1_email_es"},{"day":3,"channel":"sms","template":"ohf_d3_sms_es"},{"day":7,"channel":"email","template":"ohf_d7_email_es"},{"day":14,"channel":"email","template":"ohf_d14_email_es"}]}];
  return DB.msg;
}
function msgApi(u) {
  var store = msgStore();
  return window.TCMsgServer.create(store, {
    Fail: Fail, nid: nid, now: now,
    clients: function (user) { return DB.crmClients.filter(function (c) { return !c.deleted && c.ownerId === user.id && crmWsMatch(c); }); },
    allClients: function () { return DB.crmClients.filter(function (c) { return !c.deleted && crmWsMatch(c); }); },
    getClient: function (id) { return DB.crmClients.filter(function (c) { return c.id === id; })[0]; },
    canSee: function (user, c) { return crmSee(user, c); },
    isAdmin: function (user) { return user.role === 'admin'; },
    currentWs: function () { return CRM_WS_NOW; },
    userEmail: function (user) { return user.email || 'admin@demo.test'; },
    tokenSecret: function () { return 'demo-msg-secret'; },
    publicBase: function () { return 'https://app.enesmarealty.com/transactions/'; },
    sendTwilio: function (conn, sec, to, body) {
      if (!sec) Fail('Enter the auth token.');
      if (String(sec).indexOf('bad') === 0) Fail('Twilio rejected the token.', 'UPSTREAM');
      return { sid: 'SM' + nid(''), status: 'queued' };
    },
    pollTwilio: function () { return { status: 'delivered' }; },
    inboundTwilio: function () { return DB.msg.inbound || []; },
    sendEmail: function (conn, sec, mail) {
      if (!sec) Fail('Enter the app password.');
      if (String(sec).indexOf('bad') === 0) Fail('Mailbox rejected the password.', 'UPSTREAM');
      mail = mail || {};
      if (mail.cc || mail.bcc) Fail('This email cannot copy anyone.');
      var to = String(mail.to || '');
      if (!to || to.indexOf(',') >= 0 || to.indexOf(';') >= 0) Fail('Each email goes to one person.');
      if (DB.msg.failTo && DB.msg.failTo[to]) Fail(DB.msg.failTo[to], 'UPSTREAM');
      DB.msg.sent = DB.msg.sent || [];
      DB.msg.sent.push({ to: to, cc: '', bcc: '', subject: mail.subject || '', imageUrl: mail.imageUrl || '', imageAlt: mail.imageAlt || '', text: mail.text || '' });
      return { id: 'EM' + nid('') };
    }
  });
}
['msgBoot', 'msgClient', 'msgSaveClient', 'msgLog', 'msgSendTwilio', 'msgSendEmail', 'msgSaveTemplate', 'msgDeleteTemplate', 'msgPreview', 'msgSaveCampaign', 'msgApprove', 'msgCampaign', 'msgCampaignAct', 'msgSaveConnector', 'msgTestConnector', 'msgDeleteConnector', 'msgSetPhases', 'msgProcess', 'msgSaveSignature', 'msgStartBlueprint'].forEach(function (name) {
  A[name] = function (b, u) { crmGate(u); crmWsBegin(b, u); return msgApi(u)[name](b, u); };
});
A.msgUnsubscribe = function (b) { return msgApi({ id: '', role: 'agent' }).msgUnsubscribe(b); };
if (window.TCCampServer) {
  window.TCCampServer.install({
    Fail: Fail, nid: nid, now: now, db: function () { return DB; },
    users: function () { return DB.users; },
    userById: function (id) { return user(id); },
    isAdmin: function (u) { return u.role === 'admin'; },
    workspace: function (b, u) { return crmWsWant(b || {}, u); },
    currentWs: function () { return CRM_WS_NOW; },
    getClient: function (id) { return DB.crmClients.filter(function (c) { return c.id === id; })[0] || null; },
    allClients: function () { return DB.crmClients; },
    optedOut: function (c) {
      var st = msgStore();
      var x = st.extras && st.extras[c.id];
      return !!(x && (x.emailOptOut || String(x.emailConsent || '').toLowerCase() === 'no'));
    },
    badEmail: function (c) {
      return !!(c && c.emailBad && (!c.emailBadAddress || String(c.emailBadAddress).trim().toLowerCase() === String(c.email || '').trim().toLowerCase()));
    },
    sendEmail: function (actor, client, subject, body, imageUrl, imageAlt) {
      return msgApi(actor).msgSendEmail({ clientId: client.id, subject: subject, body: body, confirmed: true, imageUrl: imageUrl || '', imageAlt: imageAlt || '' }, actor);
    },
    sendTest: function (actor, to, subject, body, imageUrl, imageAlt) {
      var st = msgStore();
      st.sent = st.sent || [];
      st.sent.push({ to: to, cc: '', bcc: '', subject: subject, imageUrl: imageUrl || '', imageAlt: imageAlt || '', text: body, test: true });
      return { id: 'TEST' };
    },
    addNote: function (actor, client, text) {
      DB.crmNotes.push({ id: nid('CN'), clientId: client.id, userId: actor.id, text: text, createdAt: now(), deleted: false });
    }
  });
  ['crmCampaignBoot', 'crmCampaignGet', 'crmCampaignSave', 'crmCampaignDelete', 'crmCampaignPause', 'crmCampaignCopy', 'crmCampaignEnroll', 'crmCampaignMembers', 'crmCampaignTick', 'crmCampaignApprove', 'crmCampaignSendTest'].forEach(function (name) {
    A[name] = function (b, u) { crmGate(u); crmWsBegin(b, u); return window.TCCampApi[name](b, u); };
  });
}
if (window.TCListingAlertsServer) {
  window.TCListingAlertApi = window.TCListingAlertsServer.create({
    Fail: Fail, nid: nid, now: now, db: function () { return DB; },
    getClient: function (id) { return DB.crmClients.filter(function (c) { return c.id === id; })[0] || null; },
    allClients: function () { return DB.crmClients; },
    canSee: function (u, c) { return crmSee(u, c); },
    isAdmin: function (u) { return u.role === 'admin'; },
    msgStore: function () { return msgStore(); },
    userById: function (id) { return user(id); },
    users: function () { return DB.users; },
    addNote: function (actor, client, text) {
      DB.crmNotes.push({ id: nid('CN'), clientId: client.id, userId: actor.id, text: text, createdAt: now(), deleted: false });
    }
  });
  ['getListingAlerts', 'saveListingAlert', 'deleteListingAlert', 'toggleListingAlert', 'searchListingAlertMatches', 'previewListingAlert', 'runListingAlertsBatch', 'getListingFavorites', 'markListingFavoritesRead'].forEach(function (name) {
    A[name] = function (b, u) { crmGate(u); crmWsBegin(b, u); return window.TCListingAlertApi[name](b, u); };
  });
  A.listingAlertUnsubscribe = function (b) { return window.TCListingAlertApi.listingAlertUnsubscribe(b); };
  A.recordListingFavorite = function (b) { return window.TCListingAlertApi.recordListingFavorite(b); };
  A.removeListingFavorite = function (b, u) { return window.TCListingAlertApi.removeListingFavorite(b, u); };
  A.trackListingAlertOpen = function (b) { return window.TCListingAlertApi.trackListingAlertOpen(b); };
  A.trackListingAlertClick = function (b) { return window.TCListingAlertApi.trackListingAlertClick(b); };
  A.listingAlertTwilioStatus = function (b) { return window.TCListingAlertApi.listingAlertTwilioStatus(b); };
}
function crmCaptureLead(b, u, source) {
  crmGate(u); crmWsBegin(b, u);
  var ownerId = (u.role === 'admin' && b.agentId) ? b.agentId : u.id;
  var email = crmEmail(b.email), phone = crmPhone(b.phone);
  var match = DB.crmClients.filter(function (c) {
    if (c.deleted || c.ownerId !== ownerId) return false;
    return (email && String(c.email || '').toLowerCase() === String(email).toLowerCase()) || (phone && c.phone && crmPhone(c.phone) === phone);
  })[0];
  var client = {
    firstName: String(b.firstName || (match && match.firstName) || '').trim(),
    lastName: String(b.lastName || (match && match.lastName) || '').trim(),
    phone: phone || (match && match.phone) || '',
    email: email || (match && match.email) || '',
    address: String(b.address || (match && match.address) || '').trim(),
    type: b.type || (match && match.type) || 'buyer',
    status: (match && match.status) || 'New Lead',
    source: source
  };
  return A.crmSaveClient({ id: match ? match.id : '', ownerId: ownerId, client: client }, u);
}
A.captureWebsiteLead = function (b, u) { return crmCaptureLead(b, u, 'Website'); };
A.captureSoldLead = function (b, u) { return crmCaptureLead(b, u, 'SOLD.com'); };
A.captureOpenHouseLead = function (b, u) { return crmCaptureLead(b, u, 'Open House'); };
var OPEN = { ping: 1, login: 1, requestPasswordCode: 1, resetPasswordWithCode: 1, msgUnsubscribe: 1, listingAlertUnsubscribe: 1, recordListingFavorite: 1, removeListingFavorite: 1, trackListingAlertOpen: 1, trackListingAlertClick: 1, listingAlertTwilioStatus: 1 };
window.TC_MOCK = {
  call: function (body) {
    return new Promise(function (res) {
      setTimeout(function () {
        try {
          var fn = A[body.action]; if (!fn) Fail('Unknown action.');
          var u = null;
          if (!OPEN[body.action]) {
            u = user(DB.sessions[body.token]); if (!u || !u.active) Fail('Please sign in again.', 'AUTH');
            if (u.mustChange && ['me', 'changePassword', 'logout'].indexOf(body.action) < 0) Fail('Choose a new password first.', 'MUST_CHANGE');
          } else if (body.token && DB.sessions[body.token]) {
            u = user(DB.sessions[body.token]);
          }
          CRM_WS_NOW = 'personal';
          var data = fn(JSON.parse(JSON.stringify(body)), u);
          saveDemoState();
          res({ ok: true, data: JSON.parse(JSON.stringify(data)) });
        } catch (e) { if (!e.tc) console.error(e); res({ ok: false, error: e.message, code: e.code || 'ERR' }); }
      }, 120);
    });
  }
};
})();
