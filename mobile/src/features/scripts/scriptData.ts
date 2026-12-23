/**
 * Call scripts, ported from the website (frontend/src/constants/scriptData.js).
 * The script text and field ids live only in the clients; the server stores the
 * typed-in values under users/{uid}.scriptValues[scriptId][fieldId].
 * Keep ids identical to the website so values stay shared between the two.
 */
export type ScriptPrompt = {
  text?: string;
  /** Inline fill-in: the value is spoken between `text` and `after`. */
  field?: string;
  after?: string;
  label?: string;
  placeholder?: string;
  badge?: string;
  badgeColor?: string;
  italic?: boolean;
};

export type ScriptField = { id: string; label: string; type: string; placeholder?: string; fullWidth?: boolean; icon?: string };

export type ScriptSection = {
  id: string;
  title: string;
  icon?: string;
  color?: string;
  prompts?: ScriptPrompt[];
  fields?: ScriptField[];
  fieldLayout?: string;
  additionalPrompts?: ScriptPrompt[];
  additionalFields?: ScriptField[];
  additionalFieldLayout?: string;
  tip?: string;
  /** Multi-select; stored as an array of the chosen option labels. */
  conditionGroup?: { label: string; options: string[]; id: string };
  trailingFields?: ScriptField[];
  trailingFieldLayout?: string;
  quoteTiers?: { label: string; id: string; placeholder: string; emoji: string }[];
  trailingPrompts?: ScriptPrompt[];
  warning?: string;
  checklist?: string[];
  trailingChecklist?: string[];
  morePrompts?: ScriptPrompt[];
  moreFields?: ScriptField[];
  finalPrompts?: ScriptPrompt[];
  finalFields?: ScriptField[];
  bankPrompts?: ScriptPrompt[];
  bankFields?: ScriptField[];
  bankFieldLayout?: string;
  closingPrompts?: ScriptPrompt[];
};

export type Script = { id: string; title: string; subtitle: string; sections: ScriptSection[] };

const finalExpenseEn: Script = {
  id: 'final-expense-en',
  title: 'Final Expense (English)',
  subtitle: 'Final Expense (English) Sales Script',
  sections: [
    {
      id: 'opening',
      title: 'Opening',
      icon: 'phone',
      color: 'green',
      prompts: [
        { text: '"Hi, this is', field: 'agentName', after: 'I am the Licensed Insurance Agent who will be working with you. Who do I have the pleasure of speaking with?"' },
        { label: 'Client Name', field: 'clientName', placeholder: "Client's name" },
        { text: '"I see here you are calling in to compare options for final expense coverage today?"', badge: 'If yes, continue' },
        { text: '"Perfect, and you are between the ages of 50 and 80 years old, is that correct?"', badge: 'If yes, continue' },
        { text: '"Awesome, now just so you are aware, these programs aren\'t free but we do have multiple discount options to provide you the most coverage possible at the cheapest rate. Does that sound good?"' },
        { text: '"And for discount purposes, you do have an active checking or savings account, right?"', badge: 'If no — ask if they have a direct express card', badgeColor: 'orange' },
        { text: '"Great, and I see you\'re calling in from', field: 'clientState', placeholder: 'State', after: 'or you live in which state?"' },
      ],
    },
    {
      id: 'contact-info',
      title: 'Give Them Your Contact Info',
      icon: 'user',
      color: 'green',
      prompts: [
        { text: '"Perfect, and then do you happen to have a pen and paper handy? I\'m just going to have you write down a little bit of my information?"' },
        { text: '(Proceed to give your Full Name and Contact Info to them & NPN Number) *If Mobile Number, you can text it to them.', italic: true },
      ],
      fields: [
        { id: 'yourName', label: 'Your Name', type: 'text', placeholder: 'Your Name' },
        { id: 'yourPhone', label: 'Phone Number', type: 'text', placeholder: 'Your Phone' },
        { id: 'npnNumber', label: 'NPN Number', type: 'text', placeholder: 'NPN' },
      ],
      fieldLayout: 'grid-3',
    },
    {
      id: 'pain-point',
      title: 'Find Pain Point / Why',
      icon: 'heart',
      color: 'orange',
      prompts: [
        { text: '"Now, were you looking to just take care of the funeral and final expenses, or were you looking to leave some I Love You Money behind?"' },
        { text: '"And did you know if you wanted to be buried or cremated?"' },
      ],
      fields: [
        { id: 'burialOrCremation', label: 'Burial or Cremation', type: 'text', placeholder: 'Burial / Cremation' },
      ],
    },
    {
      id: 'beneficiary',
      title: 'Beneficiary Information',
      icon: 'user',
      color: 'orange',
      prompts: [
        { text: '"Now [Customer Name], is there someone you had in mind as the beneficiary, or is there someone who would be responsible for everything after your passing?"' },
      ],
      fields: [
        { id: 'beneficiaryName', label: 'Beneficiary Name', type: 'text', placeholder: 'First Name' },
        { id: 'beneficiaryRelationship', label: 'Relationship', type: 'text', placeholder: 'Spouse, Sibling, Child, etc' },
      ],
      fieldLayout: 'grid-2',
    },
    {
      id: 'explain-process',
      title: 'Explain Process & Remove Objections',
      icon: 'file',
      color: 'dark',
      prompts: [
        { text: '"Just so you know, our process is pretty simple... I\'m a broker so I work with over 50 different insurance companies to make sure you get the cheapest rate and max benefit possible. Does that make sense, First Name?"' },
        { text: '"All of our Insurance Carriers are A-rated like **Mutual of Omaha, Americo, Aetna, and Royal Neighbors**. You\'ve probably heard of a couple of those, right?"' },
        { text: '"We make sure you don\'t get penalized for any pre-existing conditions so I can make sure we get you the best options. I\'m just going to ask a few health questions to see which company might be able to approve you for coverage, okay?"' },
      ],
    },
    {
      id: 'health-lifestyle',
      title: 'Health & Lifestyle Information',
      icon: 'heart',
      color: 'red',
      prompts: [
        { text: '"So first things first, are you a smoker or a non-smoker...?"' },
      ],
      fields: [
        { id: 'smoker', label: 'Smoker', type: 'checkbox' },
        { id: 'dob', label: 'DOB', type: 'text', placeholder: 'MM/DD/YYYY' },
        { id: 'currentAge', label: 'Current Age', type: 'text', placeholder: 'Age' },
      ],
      fieldLayout: 'inline-3',
      additionalPrompts: [
        { text: '"Are you taking any medications for anything right now?"' },
      ],
      additionalFields: [
        { id: 'medicationNames', label: 'Medication Names', type: 'text', placeholder: 'Medications' },
        { id: 'medicationsFor', label: 'What they\'re for', type: 'text', placeholder: 'Diabetes, Blood Pressure, etc' },
      ],
      additionalFieldLayout: 'grid-2',
      tip: 'Tip: If they say diabetes, ask "Do you take metformin or insulin?" — makes you sound more educated',
      conditionGroup: {
        label: 'Any Major Medicals in the last 4 years? (Circle all that apply)',
        options: ['Cancer', 'Heart Attack', 'Stroke', 'COPD', 'Blood Clots', 'Organ/Renal Failure', 'Kidney Dialysis'],
        id: 'majorMedicals',
      },
      trailingFields: [
        { id: 'otherConditions', label: 'Other Conditions', type: 'text', placeholder: 'Other conditions...' },
        { id: 'diagnosisDate', label: 'Year/Month of Diagnosis', type: 'text', placeholder: 'MM/YYYY' },
      ],
      trailingFieldLayout: 'grid-2',
    },
    {
      id: 'income',
      title: 'Income Questions',
      icon: 'dollar',
      color: 'green',
      prompts: [
        { text: '"Now First Name, what I do is I quote within the 4–5% range of monthly income so no food is being taken off the table and I make sure this fits comfortably..."' },
        { text: '"Remind me, are you currently working, retired, or disabled?"' },
        { text: '"Gotcha... and then on a monthly basis, about how much does that bring you in each month?"' },
      ],
      fields: [
        { id: 'employmentStatus', label: 'Employment Status', type: 'text', placeholder: 'Working / Retired / Disabled' },
        { id: 'monthlyIncome', label: 'Monthly Income', type: 'text', placeholder: '$' },
      ],
      fieldLayout: 'grid-2',
      tip: 'Tip: Multiply their monthly income by 7% to get the price range to quote.',
    },
    {
      id: 'quote-options',
      title: 'Quote Options',
      icon: 'circle',
      color: 'orange',
      prompts: [
        { text: '"Do you still have your piece of paper with you? I\'m going to show you a few options... Write down Gold, Silver, Bronze on your paper and space it out a bit. Like the medals..."' },
        { text: '*When list prices make sure that you always say "Bucks" and not dollars', italic: true },
      ],
      quoteTiers: [
        { label: 'GOLD', id: 'goldPrice', placeholder: '$XX/mo', emoji: '🥇' },
        { label: 'SILVER', id: 'silverPrice', placeholder: '$XX/mo', emoji: '🥈' },
        { label: 'BRONZE', id: 'bronzePrice', placeholder: '$XX/mo', emoji: '🥉' },
      ],
      trailingPrompts: [
        { text: '"Out of these 3 options, which one looks the best and is the most comfortable to see if you can get approved for this?"' },
      ],
      trailingFields: [
        { id: 'selectedOption', label: 'Selected Option', type: 'text', placeholder: 'Gold / Silver / Bronze' },
      ],
    },
    {
      id: 'before-application',
      title: 'Before Application',
      icon: 'phone',
      color: 'dark',
      prompts: [
        { text: '"Okay, now what I\'m going to do is pull up this 3 minute application..."' },
        { text: '"Does your phone receive text messages, correct?"' },
        { text: '"Awesome, I\'m sending you over a copy of my Driver\'s License, attached to it will have my Department of Insurance license and also a copy of my business card. Since I\'ll be your insurance agent moving forward I need you to print this out and place it on your refrigerator okay?"' },
      ],
      warning: 'DO NOT PROCEED UNTIL THEY LOOK AT IT.',
    },
    {
      id: 'policy-benefits',
      title: 'Explain Policy Benefits',
      icon: 'circle',
      color: 'green',
      prompts: [
        { text: '"The program we are looking at today is a Whole Life Policy, which means you have…"' },
      ],
      checklist: [
        'Fixed Rates for Life',
        'Fixed Coverage for Life',
        'Cash Value Accumulation included',
      ],
      trailingPrompts: [
        { text: '"So this means You Do Not Have To Worry About Your Policy or Prices Changing Later, does that make sense?"' },
      ],
      trailingChecklist: [
        'Death Benefit is 100% Tax Free',
        'Not accessible to creditors or debtors',
        'Day 1 Coverage, no waiting period',
      ],
    },
    {
      id: 'begin-application',
      title: 'Begin Application',
      icon: 'file',
      color: 'dark',
      prompts: [
        { text: '"When we get the approval started, the carrier will first ask us to confirm some basic information. Please spell your name for me when you\'re ready."' },
      ],
      fields: [
        { id: 'appFirstName', label: '1. First Name', type: 'text' },
        { id: 'appLastName', label: '2. Last Name', type: 'text' },
        { id: 'appPhone', label: '3. Phone Number', type: 'text', icon: 'phone' },
        { id: 'appEmail', label: '4. Email Address', type: 'text', icon: 'mail' },
        { id: 'appBirthState', label: '5. Birth State', type: 'text', icon: 'mapPin' },
        { id: 'appCurrentState', label: '6. Current State', type: 'text', icon: 'mapPin' },
        { id: 'appDriversLicense', label: "7. Driver's License Number", type: 'text', fullWidth: true },
      ],
      fieldLayout: 'grid-2',
      additionalPrompts: [
        { text: '"Now my mom would kill me for asking this, but what is a good height and weight for you?"' },
      ],
      additionalFields: [
        { id: 'appHeight', label: '10. Height', type: 'text', placeholder: '5\'10"' },
        { id: 'appWeight', label: '11. Weight', type: 'text', placeholder: 'lbs' },
      ],
      additionalFieldLayout: 'grid-2',
      morePrompts: [
        { text: '"You are a U.S. citizen, correct?"' },
        { text: '"When they do a quick medical background check, they\'ll have us verify your Social, go ahead with that whenever you\'re ready..."' },
      ],
      moreFields: [
        { id: 'appSSN', label: '12. Social Security Number', type: 'text', placeholder: 'XXX-XX-XXXX' },
      ],
      finalPrompts: [
        { text: '"When you get your benefits, do they normally come on the 1st, the 3rd, or on a Wednesday?"' },
      ],
      finalFields: [
        { id: 'appEffectiveDate', label: '13. Effective Date', type: 'text', placeholder: 'MM/DD/YYYY', icon: 'calendar' },
      ],
      bankPrompts: [
        { text: '"Remind me what was the name of your bank? And you did open that up in [state]?"' },
        { text: '"Let me see if [company] partners with them... Great they do! I have their routing number here on my end, can you put something in front of you to make sure I have the correct one?"' },
      ],
      bankFields: [
        { id: 'bankName', label: 'Bank Name', type: 'text' },
        { id: 'routingNumber', label: 'Routing Number', type: 'text' },
        { id: 'accountNumber', label: 'Account Number', type: 'text' },
      ],
      bankFieldLayout: 'grid-3',
    },
    {
      id: 'finalize',
      title: 'Finalize',
      icon: 'checkCircle',
      color: 'green',
      prompts: [
        { text: '"I\'m submitting this in now and to submit it, I\'m going to send you a quick confirmation code via text to see if we got this fully approved..."' },
        { text: '"We\'re just about finished. If you still have your pen and paper, please write down the following information:"' },
      ],
      fields: [
        { id: 'policyNumber', label: 'Policy Number', type: 'text' },
        { id: 'carrier', label: 'Carrier', type: 'text' },
        { id: 'benefitAmount', label: 'Benefit Amount', type: 'text', placeholder: '$' },
        { id: 'monthlyPremium', label: 'Monthly Premium', type: 'text', placeholder: '$' },
        { id: 'startDate', label: 'Start Date', type: 'text' },
      ],
      fieldLayout: 'grid-3-2',
      closingPrompts: [
        { text: '"You\'ll receive your policy packet in the mail within 7–10 business days."' },
        { text: '"Please keep one copy for yourself and one for your beneficiary."' },
        { text: '"If anything were to happen, your beneficiary would call the customer service number on the policy with a death certificate and receive the benefit within 24–48 hours."' },
        { text: '"If you have any questions at all, don\'t hesitate to reach out."' },
      ],
    },
  ],
};

const finalExpenseEs: Script = {
  id: 'final-expense-es',
  title: 'Final Expense (Español)',
  subtitle: 'Guión de Ventas de Gastos Finales (Español)',
  sections: [
    {
      id: 'apertura',
      title: 'Apertura',
      icon: 'phone',
      color: 'green',
      prompts: [
        { text: '"Hola, le habla', field: 'agentName', after: 'soy el Agente de Seguros Licenciado que va a trabajar con usted. ¿Con quién tengo el placer de hablar?"' },
        { label: 'Nombre del Cliente', field: 'clientName', placeholder: 'Nombre del cliente' },
        { text: '"Veo que está llamando para comparar opciones de cobertura de gastos finales hoy, ¿correcto?"', badge: 'Si sí, continúe' },
        { text: '"Perfecto, y usted tiene entre 50 y 80 años, ¿correcto?"', badge: 'Si sí, continúe' },
        { text: '"Excelente, ahora solo para que sepa, estos programas no son gratuitos pero sí tenemos múltiples opciones de descuento para proporcionarle la mayor cobertura posible al precio más económico. ¿Le parece bien?"' },
        { text: '"Y para propósitos de descuento, ¿usted tiene una cuenta de cheques o ahorros activa?"' },
        { text: '"Genial, y veo que llama desde', field: 'clientState', placeholder: 'Estado', after: '¿o en qué estado vive?"' },
      ],
    },
    {
      id: 'info-contacto',
      title: 'Dar Su Información de Contacto',
      icon: 'user',
      color: 'green',
      prompts: [
        { text: '"Perfecto, ¿tiene a la mano un bolígrafo y papel? Le voy a dar un poco de mi información."' },
      ],
      fields: [
        { id: 'yourName', label: 'Su Nombre', type: 'text', placeholder: 'Su Nombre' },
        { id: 'yourPhone', label: 'Teléfono', type: 'text', placeholder: 'Su Teléfono' },
        { id: 'npnNumber', label: 'Número NPN', type: 'text', placeholder: 'NPN' },
      ],
      fieldLayout: 'grid-3',
    },
    {
      id: 'punto-dolor',
      title: 'Encontrar Punto de Dolor / Por Qué',
      icon: 'heart',
      color: 'orange',
      prompts: [
        { text: '"¿Usted estaba buscando cubrir solo los gastos funerarios y finales, o también quería dejar algo de dinero extra para sus seres queridos?"' },
        { text: '"¿Y ya sabe si prefiere ser enterrado o cremado?"' },
      ],
      fields: [
        { id: 'burialOrCremation', label: 'Entierro o Cremación', type: 'text', placeholder: 'Entierro / Cremación' },
      ],
    },
    {
      id: 'beneficiario',
      title: 'Información del Beneficiario',
      icon: 'user',
      color: 'orange',
      prompts: [
        { text: '"¿Tiene a alguien en mente como beneficiario, o hay alguien que sería responsable de todo después de su fallecimiento?"' },
      ],
      fields: [
        { id: 'beneficiaryName', label: 'Nombre del Beneficiario', type: 'text', placeholder: 'Nombre' },
        { id: 'beneficiaryRelationship', label: 'Parentesco', type: 'text', placeholder: 'Esposo/a, Hermano/a, Hijo/a, etc' },
      ],
      fieldLayout: 'grid-2',
    },
    {
      id: 'explicar-proceso',
      title: 'Explicar Proceso y Remover Objeciones',
      icon: 'file',
      color: 'dark',
      prompts: [
        { text: '"Nuestro proceso es bastante simple... Soy un corredor, así que trabajo con más de 50 compañías de seguros diferentes para asegurar que usted obtenga la tarifa más económica y el máximo beneficio posible."' },
        { text: '"Todas nuestras aseguradoras son de categoría A, como **Mutual of Omaha, Americo, Aetna y Royal Neighbors**."' },
        { text: '"Nos aseguramos de que no sea penalizado por condiciones preexistentes. Voy a hacer unas preguntas de salud para ver qué compañía podría aprobarle, ¿está bien?"' },
      ],
    },
    {
      id: 'salud',
      title: 'Información de Salud y Estilo de Vida',
      icon: 'heart',
      color: 'red',
      prompts: [
        { text: '"Primero que nada, ¿usted fuma o no fuma?"' },
      ],
      fields: [
        { id: 'smoker', label: 'Fumador', type: 'checkbox' },
        { id: 'dob', label: 'Fecha de Nacimiento', type: 'text', placeholder: 'DD/MM/AAAA' },
        { id: 'currentAge', label: 'Edad Actual', type: 'text', placeholder: 'Edad' },
      ],
      fieldLayout: 'inline-3',
      additionalPrompts: [
        { text: '"¿Está tomando algún medicamento actualmente?"' },
      ],
      additionalFields: [
        { id: 'medicationNames', label: 'Medicamentos', type: 'text', placeholder: 'Medicamentos' },
        { id: 'medicationsFor', label: 'Para qué son', type: 'text', placeholder: 'Diabetes, Presión, etc' },
      ],
      additionalFieldLayout: 'grid-2',
      conditionGroup: {
        label: '¿Alguna condición médica grave en los últimos 4 años?',
        options: ['Cáncer', 'Infarto', 'Derrame', 'EPOC', 'Coágulos', 'Insuficiencia Renal', 'Diálisis'],
        id: 'majorMedicals',
      },
      trailingFields: [
        { id: 'otherConditions', label: 'Otras Condiciones', type: 'text', placeholder: 'Otras condiciones...' },
        { id: 'diagnosisDate', label: 'Fecha de Diagnóstico', type: 'text', placeholder: 'MM/AAAA' },
      ],
      trailingFieldLayout: 'grid-2',
    },
    {
      id: 'ingresos',
      title: 'Preguntas de Ingresos',
      icon: 'dollar',
      color: 'green',
      prompts: [
        { text: '"Lo que hago es cotizar dentro del 4–5% del ingreso mensual para asegurar que le quede cómodo..."' },
        { text: '"¿Actualmente está trabajando, jubilado/a o discapacitado/a?"' },
        { text: '"¿Y aproximadamente cuánto le llega al mes?"' },
      ],
      fields: [
        { id: 'employmentStatus', label: 'Estado Laboral', type: 'text', placeholder: 'Trabajando / Jubilado / Discapacitado' },
        { id: 'monthlyIncome', label: 'Ingreso Mensual', type: 'text', placeholder: '$' },
      ],
      fieldLayout: 'grid-2',
    },
    {
      id: 'cotizacion',
      title: 'Opciones de Cotización',
      icon: 'circle',
      color: 'orange',
      quoteTiers: [
        { label: 'ORO', id: 'goldPrice', placeholder: '$XX/mes', emoji: '🥇' },
        { label: 'PLATA', id: 'silverPrice', placeholder: '$XX/mes', emoji: '🥈' },
        { label: 'BRONCE', id: 'bronzePrice', placeholder: '$XX/mes', emoji: '🥉' },
      ],
      trailingFields: [
        { id: 'selectedOption', label: 'Opción Seleccionada', type: 'text', placeholder: 'Oro / Plata / Bronce' },
      ],
    },
    {
      id: 'finalizar',
      title: 'Finalizar',
      icon: 'checkCircle',
      color: 'green',
      prompts: [
        { text: '"Estoy enviando esto ahora y para someterlo, le voy a enviar un código de confirmación por mensaje de texto..."' },
      ],
      fields: [
        { id: 'policyNumber', label: 'Número de Póliza', type: 'text' },
        { id: 'carrier', label: 'Aseguradora', type: 'text' },
        { id: 'benefitAmount', label: 'Monto del Beneficio', type: 'text', placeholder: '$' },
        { id: 'monthlyPremium', label: 'Prima Mensual', type: 'text', placeholder: '$' },
        { id: 'startDate', label: 'Fecha de Inicio', type: 'text' },
      ],
      fieldLayout: 'grid-3-2',
      closingPrompts: [
        { text: '"Recibirá su paquete de póliza por correo en 7–10 días hábiles."' },
        { text: '"Guarde una copia para usted y una para su beneficiario."' },
        { text: '"Si tiene alguna pregunta, no dude en comunicarse."' },
      ],
    },
  ],
};

const medicare: Script = {
  id: 'medicare',
  title: 'Medicare',
  subtitle: 'Medicare Supplement & Advantage Sales Script',
  sections: [
    {
      id: 'opening',
      title: 'Opening',
      icon: 'phone',
      color: 'green',
      prompts: [
        { text: '"Hi, this is', field: 'agentName', after: 'I\'m a Licensed Insurance Agent. I\'m calling because you recently inquired about Medicare options. Is that correct?"' },
        { label: 'Client Name', field: 'clientName', placeholder: "Client's name" },
        { text: '"Great, and can I confirm — are you currently enrolled in Medicare Parts A and B?"', badge: 'If yes, continue' },
        { text: '"And what is your zip code so I can look up the plans available in your area?"' },
      ],
      fields: [
        { id: 'zipCode', label: 'Zip Code', type: 'text', placeholder: 'Zip Code' },
      ],
    },
    {
      id: 'verify-eligibility',
      title: 'Verify Eligibility',
      icon: 'checkCircle',
      color: 'green',
      prompts: [
        { text: '"Just to confirm a few things so I can find you the best plan..."' },
      ],
      fields: [
        { id: 'medicarePartA', label: 'Medicare Part A Effective Date', type: 'text', placeholder: 'MM/YYYY' },
        { id: 'medicarePartB', label: 'Medicare Part B Effective Date', type: 'text', placeholder: 'MM/YYYY' },
        { id: 'medicareBeneficiaryNumber', label: 'Medicare Beneficiary Number (MBI)', type: 'text', placeholder: 'MBI' },
        { id: 'dob', label: 'Date of Birth', type: 'text', placeholder: 'MM/DD/YYYY' },
      ],
      fieldLayout: 'grid-2',
    },
    {
      id: 'current-coverage',
      title: 'Current Coverage Review',
      icon: 'file',
      color: 'dark',
      prompts: [
        { text: '"Do you currently have any Medicare Supplement or Medicare Advantage plan?"' },
        { text: '"Are you happy with it, or have you been experiencing any issues — like high out-of-pocket costs, doctor network limitations, or premium increases?"' },
      ],
      fields: [
        { id: 'currentPlan', label: 'Current Plan', type: 'text', placeholder: 'Plan name or None' },
        { id: 'currentPremium', label: 'Current Monthly Premium', type: 'text', placeholder: '$' },
        { id: 'mainConcern', label: 'Main Concern / Issue', type: 'text', placeholder: 'Cost, network, coverage gaps...' },
      ],
    },
    {
      id: 'plan-comparison',
      title: 'Plan Comparison & Recommendation',
      icon: 'circle',
      color: 'orange',
      prompts: [
        { text: '"Based on what you\'ve told me, let me pull up the plans available in your area..."' },
        { text: '"I\'m going to compare a few options for you — I want to make sure we find the best balance of coverage and cost."' },
      ],
      fields: [
        { id: 'recommendedPlan', label: 'Recommended Plan', type: 'text', placeholder: 'Plan name' },
        { id: 'recommendedPremium', label: 'Monthly Premium', type: 'text', placeholder: '$' },
        { id: 'planType', label: 'Plan Type', type: 'text', placeholder: 'Supplement / Advantage / PDP' },
        { id: 'carrier', label: 'Carrier', type: 'text' },
      ],
      fieldLayout: 'grid-2',
      tip: 'Tip: Always present at least 2 options so the client feels they have a choice.',
    },
    {
      id: 'enrollment',
      title: 'Enrollment',
      icon: 'file',
      color: 'green',
      prompts: [
        { text: '"Great, let\'s go ahead and get you enrolled. The carrier will need to verify some information..."' },
      ],
      fields: [
        { id: 'appFirstName', label: 'First Name', type: 'text' },
        { id: 'appLastName', label: 'Last Name', type: 'text' },
        { id: 'appDOB', label: 'Date of Birth', type: 'text', placeholder: 'MM/DD/YYYY' },
        { id: 'appPhone', label: 'Phone', type: 'text' },
        { id: 'appEmail', label: 'Email', type: 'text' },
        { id: 'appAddress', label: 'Mailing Address', type: 'text', fullWidth: true },
      ],
      fieldLayout: 'grid-2',
      additionalFields: [
        { id: 'primaryDoctor', label: 'Primary Care Doctor', type: 'text' },
        { id: 'pharmacy', label: 'Preferred Pharmacy', type: 'text' },
      ],
      additionalFieldLayout: 'grid-2',
    },
    {
      id: 'closing',
      title: 'Closing',
      icon: 'checkCircle',
      color: 'green',
      prompts: [
        { text: '"You\'re all set! Here\'s a summary of what we\'ve enrolled you in..."' },
      ],
      fields: [
        { id: 'enrolledPlan', label: 'Enrolled Plan', type: 'text' },
        { id: 'enrolledCarrier', label: 'Carrier', type: 'text' },
        { id: 'enrolledPremium', label: 'Monthly Premium', type: 'text', placeholder: '$' },
        { id: 'effectiveDate', label: 'Effective Date', type: 'text', placeholder: 'MM/DD/YYYY' },
      ],
      fieldLayout: 'grid-2',
      closingPrompts: [
        { text: '"You\'ll receive your new plan materials in the mail within 7–14 business days."' },
        { text: '"Your new plan becomes effective on the date we discussed. Until then, your current coverage remains active."' },
        { text: '"If you have any questions, don\'t hesitate to call me directly."' },
      ],
    },
  ],
};

const aca: Script = {
  id: 'aca',
  title: 'ACA / Health Insurance',
  subtitle: 'Affordable Care Act / Health Insurance Marketplace Script',
  sections: [
    {
      id: 'opening',
      title: 'Opening',
      icon: 'phone',
      color: 'green',
      prompts: [
        { text: '"Hi, this is', field: 'agentName', after: 'I\'m a Licensed Insurance Agent helping people find affordable health coverage. I understand you\'re looking for health insurance options?"' },
        { label: 'Client Name', field: 'clientName', placeholder: "Client's name" },
        { text: '"Great — I\'m going to help you see if you qualify for any subsidies or tax credits that can lower your monthly premium, sometimes all the way to $0."' },
      ],
    },
    {
      id: 'household-info',
      title: 'Household Information',
      icon: 'user',
      color: 'green',
      prompts: [
        { text: '"Let me gather some quick information to see what you qualify for..."' },
      ],
      fields: [
        { id: 'householdSize', label: 'Household Size', type: 'text', placeholder: 'Number of people' },
        { id: 'applicantAge', label: 'Your Age', type: 'text', placeholder: 'Age' },
        { id: 'spouseAge', label: 'Spouse Age (if applicable)', type: 'text', placeholder: 'Age or N/A' },
        { id: 'dependents', label: 'Number of Dependents', type: 'text', placeholder: '0' },
        { id: 'zipCode', label: 'Zip Code', type: 'text', placeholder: 'Zip Code' },
        { id: 'county', label: 'County', type: 'text', placeholder: 'County' },
      ],
      fieldLayout: 'grid-2',
    },
    {
      id: 'income-verification',
      title: 'Income Verification',
      icon: 'dollar',
      color: 'orange',
      prompts: [
        { text: '"Now I need to verify your household income — this is what determines your subsidy amount..."' },
        { text: '"Are you currently employed, self-employed, or receiving any other form of income?"' },
      ],
      fields: [
        { id: 'employmentType', label: 'Employment Type', type: 'text', placeholder: 'Employed / Self-employed / Unemployed' },
        { id: 'annualIncome', label: 'Estimated Annual Household Income', type: 'text', placeholder: '$' },
        { id: 'incomeSource', label: 'Income Source', type: 'text', placeholder: 'W2, 1099, Social Security, etc' },
      ],
      tip: 'Tip: Income must be between 100%–400% of Federal Poverty Level for subsidy eligibility. For a single person in 2026, that\'s roughly $15,060–$60,240/year.',
    },
    {
      id: 'plan-options',
      title: 'Plan Options',
      icon: 'circle',
      color: 'orange',
      prompts: [
        { text: '"Based on your information, here are the plan tiers available to you..."' },
        { text: '"Plans are categorized as Bronze, Silver, Gold, and Platinum — the main difference is how costs are shared between you and the insurance company."' },
      ],
      fields: [
        { id: 'selectedTier', label: 'Selected Tier', type: 'text', placeholder: 'Bronze / Silver / Gold / Platinum' },
        { id: 'selectedPlan', label: 'Plan Name', type: 'text', placeholder: 'Plan name' },
        { id: 'monthlyPremium', label: 'Monthly Premium (after subsidy)', type: 'text', placeholder: '$' },
        { id: 'deductible', label: 'Annual Deductible', type: 'text', placeholder: '$' },
        { id: 'maxOOP', label: 'Max Out-of-Pocket', type: 'text', placeholder: '$' },
        { id: 'subsidyAmount', label: 'Monthly Subsidy / Tax Credit', type: 'text', placeholder: '$' },
      ],
      fieldLayout: 'grid-2',
    },
    {
      id: 'enrollment',
      title: 'Enrollment',
      icon: 'file',
      color: 'green',
      prompts: [
        { text: '"Let\'s get you enrolled. I\'ll need some personal information to complete the application on Healthcare.gov..."' },
      ],
      fields: [
        { id: 'appFirstName', label: 'First Name', type: 'text' },
        { id: 'appLastName', label: 'Last Name', type: 'text' },
        { id: 'appDOB', label: 'Date of Birth', type: 'text', placeholder: 'MM/DD/YYYY' },
        { id: 'appSSN', label: 'Social Security Number', type: 'text', placeholder: 'XXX-XX-XXXX' },
        { id: 'appPhone', label: 'Phone Number', type: 'text' },
        { id: 'appEmail', label: 'Email Address', type: 'text' },
        { id: 'appAddress', label: 'Street Address', type: 'text', fullWidth: true },
        { id: 'appCity', label: 'City', type: 'text' },
        { id: 'appState', label: 'State', type: 'text' },
        { id: 'appZip', label: 'Zip Code', type: 'text' },
      ],
      fieldLayout: 'grid-2',
    },
    {
      id: 'closing',
      title: 'Closing',
      icon: 'checkCircle',
      color: 'green',
      fields: [
        { id: 'confirmationNumber', label: 'Marketplace Confirmation Number', type: 'text' },
        { id: 'enrolledPlan', label: 'Enrolled Plan', type: 'text' },
        { id: 'enrolledPremium', label: 'Monthly Premium', type: 'text', placeholder: '$' },
        { id: 'effectiveDate', label: 'Coverage Effective Date', type: 'text', placeholder: 'MM/DD/YYYY' },
      ],
      fieldLayout: 'grid-2',
      closingPrompts: [
        { text: '"Congratulations! You\'re now enrolled in health coverage."' },
        { text: '"You\'ll receive a confirmation email and your insurance card in the mail within 2–3 weeks."' },
        { text: '"Remember — if your income or household size changes, let me know so we can update your application."' },
        { text: '"I\'m your agent, so feel free to reach out anytime you need help."' },
      ],
    },
  ],
};

const feInbound: Script = {
  id: 'fe-inbound',
  title: 'FE Script — Inbound',
  subtitle: 'Final Expense Life Insurance Script (Inbound)',
  sections: [
    {
      id: 'opening',
      title: 'Opening',
      icon: 'phone',
      color: 'green',
      prompts: [
        { text: '"Thank you for calling Final Expense Services, this is', field: 'agentName', after: '. Are you calling to qualify for an affordable funeral coverage plan today?"' },
        { label: 'Client Name', field: 'clientName', placeholder: "Client's name" },
        { text: '"Nice to meet you. I\'m a licensed insurance benefits specialist. What state are you calling from?"' },
        { text: '"My job is to explain these plans to you, answer any questions you have about the coverage, and help you find the most affordable coverage as well. May I please start with your first name?"' },
      ],
      fields: [
        { id: 'clientState', label: 'State', type: 'text', placeholder: 'State' },
      ],
    },
    {
      id: 'budget-check',
      title: 'Budget Pre-Qualification',
      icon: 'dollar',
      color: 'green',
      prompts: [
        { text: '"Now, [Client Name], you are aware that $2/day is $60/month and it\'s paid monthly. Is that something you\'re comfortable with?"' },
        { text: '"Now, [Client Name], we can get you up to $25,000 in coverage for $2/day but the coverage amount can go down depending on your age and health. Is that something you\'re comfortable with?"' },
        { text: '"Ok. [Client Name], now is $60/month your budget or is it more?"' },
      ],
      fields: [
        { id: 'monthlyBudget', label: 'Monthly Budget', type: 'text', placeholder: '$' },
      ],
    },
    {
      id: 'qualifying-questions',
      title: 'Qualifying Questions',
      icon: 'clipboardList',
      color: 'orange',
      prompts: [
        { text: '1. "Are you currently over the age of 50?"', badge: 'Must be YES' },
        { text: '2. "Is this coverage for you or someone else?"', badge: 'If for someone else — schedule a time when they are with that person', badgeColor: 'orange' },
        { text: '3. "Do you currently have coverage?"' },
        { text: '4. "Are you married or single?"', badge: 'If married — verify spouse is home. If NOT, schedule appointment for when spouse IS home.', badgeColor: 'orange' },
        { text: '5. "Are you receiving Social Security, Disability, or VA Benefits?"', badge: 'If no — ask: Are you currently working?' },
        { text: '6. "Do you use a Traditional Bank, Credit Union, or Direct Express Card?"', badge: 'Must use Checking/Savings — No Direct Express', badgeColor: 'red' },
      ],
      fields: [
        { id: 'overAge50', label: 'Over 50?', type: 'checkbox' },
        { id: 'coverageForSelf', label: 'Coverage for Self', type: 'checkbox' },
        { id: 'hasExistingCoverage', label: 'Has Existing Coverage', type: 'checkbox' },
        { id: 'maritalStatus', label: 'Married or Single', type: 'text', placeholder: 'Married / Single' },
        { id: 'incomeSource', label: 'Income Source', type: 'text', placeholder: 'SS / Disability / VA / Working' },
        { id: 'bankType', label: 'Bank Type', type: 'text', placeholder: 'Bank / Credit Union' },
      ],
      fieldLayout: 'grid-2',
    },
    {
      id: 'existing-coverage',
      title: 'If They Have Coverage',
      icon: 'shield',
      color: 'orange',
      prompts: [
        { text: '"[Client Name], you said you currently have coverage. Are you looking to replace or add to your coverage?"' },
        { text: '*IF THEY WANT TO REPLACE:*', italic: true },
        { text: '"How much coverage do you currently have?"' },
        { text: '"Who do you have the coverage with?"' },
        { text: '"How much do you pay per month?"' },
      ],
      fields: [
        { id: 'existingCoverageAmount', label: 'Current Coverage Amount', type: 'text', placeholder: '$' },
        { id: 'existingCarrier', label: 'Current Carrier', type: 'text', placeholder: 'Carrier name' },
        { id: 'existingMonthly', label: 'Current Monthly Payment', type: 'text', placeholder: '$' },
      ],
      fieldLayout: 'grid-3',
    },
    {
      id: 'explaining-coverage',
      title: 'Explaining the Coverage',
      icon: 'file',
      color: 'dark',
      prompts: [
        { text: '"Now, if this is the first time looking into these plans just so you are aware, these are State-Approved Whole Life plans that are designed to cover 100% of your burial, cremation, or any other final expenses that you may have."' },
        { text: '"Most of these plans are from carriers you\'ve probably heard of before, like **Mutual of Omaha, Liberty, AIG, and Transamerica** just to name a few."' },
        { text: '"They\'re also very easy to get approved since they do not make you go to a doctor or a nurse to get approved for these plans."' },
      ],
      additionalPrompts: [
        { text: '"There are typically only a couple reasons why people purchase life insurance. The first is to cover a funeral or cremation."' },
        { text: '"Which one are you leaning towards for your final arrangements? Do you know how much that costs in your area? Have you ever had to help set one up? You don\'t want family having to come out of pocket for your arrangements, right?"' },
        { text: '"The other reason people get coverage is to leave money behind for loved ones. Is that important to you as well?"' },
        { text: '"Did you have someone in mind you wanted to leave the money to?"' },
      ],
      fields: [
        { id: 'burialOrCremation', label: 'Burial or Cremation', type: 'text', placeholder: 'Burial / Cremation' },
        { id: 'beneficiaryName', label: 'Beneficiary Name', type: 'text', placeholder: 'Name' },
      ],
      fieldLayout: 'grid-2',
    },
    {
      id: 'health-questions',
      title: 'Health & Medications (Transition to Toolkits)',
      icon: 'heart',
      color: 'red',
      prompts: [
        { text: '"Now, these plans are based on 2 things. The first is your age and the second is your health, and even if your health isn\'t perfect, we may have a plan for you."' },
        { text: '"Now as far as your age goes, what is your date of birth?"' },
      ],
      fields: [
        { id: 'dob', label: 'Date of Birth', type: 'text', placeholder: 'MM/DD/YYYY' },
      ],
      additionalPrompts: [
        { text: '"And then as far as your health goes... in the last ten years:"' },
        { text: '1. "Have you had any heart, liver, or kidney issues?"' },
        { text: '2. "Any heart attacks, strokes, or cancer?"' },
        { text: '3. "Do you have diabetes or any diabetic complications, like neuropathy?"' },
        { text: '4. "Any COPD, or do you use an inhaler like albuterol for lung disease?"' },
        { text: '5. "Any other health concerns we should be aware of?"' },
        { text: '6. "Do you use nicotine products?"' },
      ],
      conditionGroup: {
        label: 'Health conditions (check all that apply)',
        options: ['Heart/Liver/Kidney', 'Heart Attack', 'Stroke', 'Cancer', 'Diabetes', 'Neuropathy', 'COPD/Inhaler', 'Nicotine'],
        id: 'healthConditions',
      },
      trailingPrompts: [
        { text: '"Now, [prospect name], please do me a favor and grab any medications that you are prescribed. I want your quote to be accurate and to make sure we aren\'t missing any information for approval."' },
      ],
      trailingFields: [
        { id: 'medications', label: 'Medications', type: 'text', placeholder: 'List medications' },
        { id: 'otherHealthConcerns', label: 'Other Concerns', type: 'text', placeholder: 'Other health concerns' },
      ],
      trailingFieldLayout: 'grid-2',
    },
    {
      id: 'quote-options',
      title: '3x Close Options',
      icon: 'circle',
      color: 'orange',
      prompts: [
        { text: '"Now I\'ve got a few plans brought up here, and we can always adjust the amounts to fit your budget. Please grab a pen and paper so that we can discuss your options."' },
        { text: '(Confirm they have pen and paper)', italic: true },
        { text: '"Let\'s start with the first option:"' },
      ],
      quoteTiers: [
        { label: 'OPTION 1', id: 'option1Price', placeholder: '$XX,XXX — $XX/mo', emoji: '🥇' },
        { label: 'OPTION 2', id: 'option2Price', placeholder: '$YY,YYY — $YY/mo', emoji: '🥈' },
        { label: 'OPTION 3', id: 'option3Price', placeholder: '$ZZ,ZZZ — $ZZ/mo', emoji: '🥉' },
      ],
      trailingPrompts: [
        { text: '"Which of those do you feel like fits your budget the best?"' },
        { text: '*If they object to the prices:*', italic: true },
        { text: '"[Prospect name], I completely understand. However, our plans fit most budgets whether they are big or small. So, let me ask you what amount are you comfortable with per month for your plan? We need this amount to get you approved."' },
      ],
      trailingFields: [
        { id: 'selectedOption', label: 'Selected Option', type: 'text', placeholder: 'Option 1 / 2 / 3' },
        { id: 'comfortableAmount', label: 'Comfortable Monthly Amount', type: 'text', placeholder: '$' },
      ],
      trailingFieldLayout: 'grid-2',
    },
    {
      id: 'application',
      title: 'Begin Application',
      icon: 'file',
      color: 'dark',
      prompts: [
        { text: '"Perfect, I think that\'s a good choice. And just to confirm, this is a comfortable monthly amount for you? Ok perfect. We\'ll go ahead and submit the application to the carrier for that then."' },
      ],
      tip: 'Begin the carrier application process now.',
    },
    {
      id: 'wrap-up',
      title: 'Wrap-Up',
      icon: 'checkCircle',
      color: 'green',
      prompts: [
        { text: '"Now we\'re just about completed, if you still have the pen and paper I\'ll have you write down a few important pieces of information."' },
      ],
      fields: [
        { id: 'policyNumber', label: 'Policy Number', type: 'text' },
        { id: 'carrier', label: 'Carrier', type: 'text' },
        { id: 'benefitAmount', label: 'Benefit Amount', type: 'text', placeholder: '$' },
        { id: 'monthlyPremium', label: 'Monthly Premium', type: 'text', placeholder: '$' },
        { id: 'startDate', label: 'Start Date', type: 'text' },
        { id: 'beneficiary', label: 'Beneficiary', type: 'text' },
      ],
      fieldLayout: 'grid-3-2',
      closingPrompts: [
        { text: '"Now, [prospect name], do you know 3–5 people that I can help with their funeral planning as well? Friends, family, or coworkers who can benefit from a plan like this? We all need this service, and I would love to help them."' },
      ],
      additionalFields: [
        { id: 'referral1', label: 'Referral 1', type: 'text', placeholder: 'Name & number' },
        { id: 'referral2', label: 'Referral 2', type: 'text', placeholder: 'Name & number' },
        { id: 'referral3', label: 'Referral 3', type: 'text', placeholder: 'Name & number' },
      ],
      additionalFieldLayout: 'grid-3',
      trailingPrompts: [
        { text: '"Now, you\'ll get a package in the mail in about 7–10 business days that will have all this information in it as well so you can review."' },
        { text: '"When you get it, make sure to make a copy of it for yourself, and one for your beneficiary. If God forbid anything happens to you, they\'ll call the number on the policy once they have the death certificate to receive the benefit amount within 24–48 hours."' },
        { text: '"Other than that, we are all set but if you have any questions, please don\'t hesitate to ask. Have a good one!"' },
      ],
    },
  ],
};

const medicareInbound: Script = {
  id: 'medicare-inbound',
  title: 'Medicare Inbound Script',
  subtitle: 'Medicare Supplement & Advantage Inbound Sales Script',
  sections: [
    {
      id: 'opening',
      title: 'Opening',
      icon: 'phone',
      color: 'blue',
      prompts: [
        { text: '"Good morning/afternoon, this is', field: 'agentName', after: ', licensed health insurance agent, and who do I have the pleasure of speaking with today?"' },
        { label: 'Client Name', field: 'clientName', placeholder: "Client's Name" },
        { text: '"Hi [Client Name]! How can I help you today?"' },
        { label: 'Reason for calling', field: 'callReason', placeholder: 'What are they calling about?' },
        { text: '"Perfect! That’s a benefit that may be offered through your Medicare! To see if I can help you today I’m going to ask you a few qualifying questions…"' },
        { text: '"But, in order to provide you information, can I please have your zipcode?"' },
        { label: 'Zip Code', field: 'zipCode', placeholder: 'Zip Code' },
        { text: '*(confirm the county)*' },
      ],
    },
    {
      id: 'qualifying',
      title: 'Qualifying Questions',
      icon: 'clipboard-list',
      color: 'indigo',
      prompts: [
        { text: '• Are you currently enrolled in both Medicare parts A and B?' },
        { text: '• Are you currently residing in a nursing home or long term care facility? *(If yes HANG UP)*' },
        { text: '• Does anyone help you with your healthcare decisions or do you have a Power of Attorney that makes your decisions for you?' },
        { text: '• Did your previous employer enroll you into an employer health group plan, or did you enroll directly through Medicare yourself?' },
        { text: '• Lastly, are you currently enrolled in any Tricare Coverage or VA Coverage?' },
        { text: '• Who is your current Medicare insurance plan through? *(If they don’t know that\'s fine, you can help them!)*' },
        { text: '"Ok great! So I do know that [Carrier Name] plans may offer those benefits. Let’s take a look at that together!"' },
      ],
    },
    {
      id: 'disclosures',
      title: 'Disclosures & Scope of Appointment',
      icon: 'shield',
      color: 'blue',
      prompts: [
        { text: '"Before we jump into it, I do need to read off a quick disclosure…"' },
        { text: '"We do not offer every plan available in your area. Currently we represent a number of organizations which offer multiple products in your area. Please contact Medicare.gov, 1-800- MEDICARE, or your local State Health Insurance Program (SHIP) to get information on all of your available options; and for your protection, I do need to inform you that this call will be monitored and recorded, Alright?"' },
        { text: '"Also, should our call get disconnected, do I have your permission to give you a call back at this number?"' },
        { text: '"Additionally, I do work for', field: 'companyName', placeholder: 'Your company name', after: ', and we offer a wide variety of plans, benefits, and programs which include Medicare Advantage & Hospital Indemnity plans as well.. and did you want to discuss all the Medicare options available to you today, or only certain ones? Okay, no problem at all! Just to be clear this conversation has no effect on your current or future health coverage, and talking to me does not obligate you to enroll or automatically enroll you in any program."' },
        { text: '"Now that we got that out of the way, I just need to confirm two quick details.. So first, you do make your own health care decisions correct? Great, and you do have active Medicare Part A as well as Part B? Excellent, and do I have your permission to verify your Medicare Eligibilities today?"' },
      ],
    },
    {
      id: 'needs-analysis',
      title: 'Needs Analysis (MARX)',
      icon: 'search',
      color: 'teal',
      prompts: [
        { text: '**AT THIS POINT YOU MUST PULL UP MARX!!!!**' },
        { text: '*Begin verifying SEPS - SEE SEP GUIDE*' },
        { text: '*VERIFY ADDRESS IN MARX IS CORRECT*' },
        { text: '"Alright perfect, I have this pulled up, and here are some of the qualifying questions.."' },
        { text: '• Do you have any specialists you’re seeing that you would like to ensure are covered?' },
        { text: '• Any preferred hospitals or clinics?' },
        { text: '• What prescription medications are you currently taking? (Name, Dosage, format, frequency, quantity)' },
        { text: '• Which Pharmacy do you currently use?' },
        { text: '***YOU MUST CONFIRM DOCTORS, MEDS, AND PHARMACY ON EVERY CALL!!!***' },
        { text: '"Ok great! I have all of this pulled up. Are there any other benefits that are important for you such as:"' },
        { text: '• Dental or any help with dentures?' },
        { text: '• Vision benefits?' },
        { text: '• How about transportation? Would it be helpful to find a plan that gives you rides to and from doctors appointments?' },
        { text: '• What about hearing? Do you have hearing aids or are you looking into getting those covered?' },
        { text: '• What about OTC benefits? Do you utilize any over-the-counter products such as vitamins, supplements or pain relievers?' },
        { text: '• Do you travel often?' },
        { text: '• Are you currently diagnosed with any chronic conditions such as diabetes, heart conditions, COPD, Asthma, or any kidney disease?' },
        { text: '• Are you currently enrolled in your states’ Medicaid assistance program?' },
        { text: '• Do you have any other healthcare needs that I need to be aware of? We may be able to save you some money on specific services you need. Anything you can tell me will help ME help YOU!' },
        { text: '"Ok fantastic! It sounds like besides [Reason for calling], your top priorities this year are [identify 2 to 4 other priorities], is that correct? Wonderful! I am going to place you on a brief hold while I review your options and find these benefits!"' },
      ],
    },
    {
      id: 'plan-presentation',
      title: 'Plan Presentation',
      icon: 'file-text',
      color: 'blue',
      prompts: [
        { text: '**NOW YOU WILL SELECT A PLAN TO DISCUSS WHAT WILL BEST FIT THE CLIENTS NEEDS**' },
        { text: '"Congratulations [Client Name]! I have great news, I was able to find an option that includes many of the benefits we discussed together! *(Highlight the 3-5 main benefits)*, would that help you out?"' },
        { text: '"Perfect! These benefits will be offered through [Carrier name and network]. Let’s review some important details before we go through the summary of benefits. Then, if everything sounds good, we will get your application completed together!"' },
        { text: '*(Once you get an agreement, go over drug cost details and doctors/pharmacy network status)*' },
        { text: '**(Read plan Summary of Benefits)**\n1. Carrier Name, Plan Name, Contract ID\n2. Monthly Premiums (even if $0)\n3. Annual Deductible (even if $0)\n4. Max Out of Pocket Limits (even if $0)\n5. Hospital Copays/Co-insurances\n6. Primary and Specialist Copays/Co-insurances\n7. Preventative Care Copays/Co-insurance\n8. Lab Services Copays/Co-insurances\n9. Emergency room and Urgent Care\n10. Mental Health Copays/Co-insurances\n11. Prescription Drug Coverage (ALL TIERS AND PHARMACIES)\n12. Dental, vision and hearing Copays/Co-insurances' },
        { text: '"…Does that all make sense [Client Name]?"' },
        { text: '"Ok Great! Now we will go through the application together over the phone. Once everything is submitted you will receive an email acknowledging that we enrolled you into the plan, and then from there you will receive your insurance cards in the mail within the next 7-10 business days and your plan will start on the 1st of next month… so let’s go ahead and get the application started."' },
      ],
    },
    {
      id: 'enrollment',
      title: 'Enrollment & Authorization',
      icon: 'edit-3',
      color: 'green',
      prompts: [
        { text: '*Proceed to application…*' },
        { text: '***AT THIS POINT, GRAB MANAGER IF YOU COULDN’T FIND AN SEP EARLIER!*** **MUST VERBALLY STATE SEP ON THE APPLICATION**' },
        { text: '"REQUIRED E-SIGNATURE AUTHORIZATION QUESTION: To consent to the E-signature enrollment, can you please state your first and last name, your date of birth, and please state \'I agree\'."' },
      ],
    },
    {
      id: 'post-close',
      title: 'Post Close',
      icon: 'check-circle',
      color: 'green',
      prompts: [
        { text: '**POST CLOSE - MUST BE READ ON EVERY CALL!!!!!!!!!**' },
        { text: '"Congratulations on your [Carrier Plan] plan. You will receive your Welcome package from [Carrier] within 10 business days, which will include your Evidence of Coverage, and ID cards, and list of plan providers/pharmacies directory. Now that your enrollment is complete here is your confirmation number for this enrollment. *(VERBALLY SAY ENROLLMENT CODE)*"' },
        { text: '"Before we wrap up today, I want to make sure you have everything you need to keep your new plan secure and avoid any issues…"' },
        { text: '"As you may know, this is the Open Enrollment Period, which means you’ll see a lot of ads on TV, on the internet, and even in your mailbox from different companies regarding financial benefits or food cards… It’s very important to understand that you cannot stack benefits—you can only have one Medicare Advantage plan at a time."' },
        { text: '"If another agent tries to talk to you about switching, enrolling, or “adding” benefits, please remember: making changes with another agent will cancel the plan we just secured for you today. This will cause you to lose the benefits we carefully reviewed and that you are entitled to."' },
        { text: '"Now to prevent that from happening [Client Name], please grab a pen and paper for this next part…"' },
        { text: '"To protect you, we’ve assigned you a specific confirmation code which is VPG-7000. If anyone calls you claiming they can make changes to your plan or add benefits but they CANNOT provide you with this code, they\'re going to try to switch your plan, and that\'s going to get rid of the benefits we secured for you today."' },
        { text: '"If you need anything whatsoever, please write down our direct phone number and call us at', field: 'officePhone', placeholder: 'Your phone number', after: '. Our office hours are Monday-Friday 10am-7pm EST. Here at Gold Heart Insurance, we want to make sure you’re fully taken care of and your coverage is protected."' },
      ],
    },
  ],
};

export const SCRIPTS: Record<string, Script> = {
  'final-expense-en': finalExpenseEn,
  'final-expense-es': finalExpenseEs,
  'medicare': medicare,
  'medicare-inbound': medicareInbound,
  'aca': aca,
  'fe-inbound': feInbound,
};

export const SCRIPT_OPTIONS: { value: string; label: string }[] = [
  { value: 'final-expense-en', label: 'Final Expense (English)' },
  { value: 'final-expense-es', label: 'Final Expense (Español)' },
  { value: 'fe-inbound', label: 'FE Script — Inbound' },
  { value: 'medicare', label: 'Medicare' },
  { value: 'medicare-inbound', label: 'Medicare Inbound' },
  { value: 'aca', label: 'ACA / Health Insurance' },
];
