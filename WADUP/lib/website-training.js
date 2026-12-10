export const trainingStrategies={
  exact_branch:'Prefer the exact locality link and verify the branch address',
  follow_location_menu:'Check the locations directory when the homepage lacks a branch link',
  check_faq:'Compare specials against the branch FAQ before routing conflicts',
  check_embeds:'Look for a public calendar embed',
  check_linked_documents:'Check venue-linked menus and schedule documents',
};

export const trainingCases=[
  {
    key:'blue-moose', name:'Blue Moose Chattanooga', website:'https://bluemooseburgersandwings.com/',
    run:{
      key:'homepage-navigation-2026-12-09', checkedOn:'2026-12-09', mode:'Supervised live navigation',
      elapsedMs:1271, toolCalls:2, pages:2, repeatedMentions:2,
      path:[
        {url:'https://bluemooseburgersandwings.com/',label:'Homepage',reason:'Start from the official site and look for the Chattanooga branch under Locations.'},
        {url:'https://bluemooseburgersandwings.com/location/chattanooga/',label:'Chattanooga',reason:'Follow the exact city link and confirm the branch at 7035 Amin Dr.'},
      ],
      checks:[
        {label:'Branch',expected:'Chattanooga location at 7035 Amin Dr.',found:'7035 Amin Dr., Chattanooga, TN 37421',status:'matched',section:'Chattanooga contact block'},
        {label:'Phone',expected:'423-803-3118',found:'423-803-3118',status:'matched',section:'Chattanooga contact block'},
        {label:'Hours',expected:'Mon–Thu 11 AM–10 PM, Fri–Sat 11 AM–11 PM, Sun 11 AM–9 PM',found:'Mon–Thu 11 AM–10 PM, Fri–Sat 11 AM–11 PM, Sun 11 AM–9 PM',status:'matched',section:'Hours'},
        {label:'Recurring activity',expected:'Tuesday Singo at 7 PM Eastern',found:'One weekly Tuesday Singo at 7 PM Eastern',status:'matched',section:'Specials & Events'},
        {label:'Happy hour and specials',expected:'Conflicting timing and discounts between two sections',found:'Specials lists weekdays 2–6 PM, half-price appetizers and liquor, and $2 off beer. FAQ lists different timing and drink prices.',status:'matched',section:'Specials & Events and FAQ',handoff:'Schedule and Deals'},
        {label:'Location menus',expected:'Two branch menu links',found:'Dinner and drink menus linked. Their contents were not needed to verify the page conflict.',status:'matched',section:'Branch menu links'},
        {label:'Profile photos',expected:'An image verified to depict this branch and cleared for WADUP reuse',found:'Page imagery was visible. Branch identity and reuse rights for a profile asset remain unresolved.',status:'unresolved',section:'Branch imagery'},
      ],
      review:'Six of seven evidence checks matched. The seventh requires asset-specific evidence and permission. Across the two selected pages there were zero false findings against the checked answers. Unlisted event recall and improvement after corrections were not measured.',
      lesson:'Start at Locations, choose the exact city label, and verify the street address before extracting schedules. Repeated blocks can describe the same series.',
    },
  },
  {key:'southside-social',name:'Southside Social',website:'https://www.thesouthsidesocial.com/'},
  {key:'backstage-bar',name:'Backstage Bar',website:'https://backstagechattanooga.com/'},
  {key:'urban-stack',name:'Urban Stack',website:'https://www.urbanstack.com/'},
  {key:'big-chill',name:'The Big Chill',website:'https://bigchillchatt.com/'},
  {key:'local-goat',name:'Local Goat',website:'https://www.local-goat.com/'},
  {key:'spare-time',name:'Spare Time',website:'https://www.sparetimeentertainment.com/'},
  {key:'tivoli',name:'Tivoli',website:'https://tivolichattanooga.com/'},
  {key:'signal',name:'The Signal',website:'https://www.thesignaltn.com/'},
  {key:'eastern',name:'The Eastern',website:'https://www.easternatl.com/'},
];
