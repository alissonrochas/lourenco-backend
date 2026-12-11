import vine from '@vinejs/vine'

const phone = () =>
  vine
    .string()
    .trim()
    .minLength(8)
    .maxLength(30)
    .regex(/^[0-9()+\-\s]+$/)

export const createCustomerValidator = vine.create({
  name: vine.string().trim().minLength(2).maxLength(120),
  phone: phone(),
})

export const lookupCustomerValidator = vine.create({ phone: phone() })
