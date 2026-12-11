import { DateTime } from 'luxon'
import type { HttpContext } from '@adonisjs/core/http'
import Service from '#models/service'
import WeeklyOpeningHour from '#models/weekly_opening_hour'
import User from '#models/user'
import { adminSessionPayload } from '#services/admin_session_payload'

export default class AdminSetupController {
  async complete({ response, auth }: HttpContext) {
    const user = await User.findOrFail(auth.use('web').user!.id)

    // Repeating a completed setup keeps the first completion date.
    if (!user.setupCompletedAt) {
      const activeService = await Service.query().where('isActive', true).first()
      if (!activeService) {
        return response.conflict({
          message: 'Cadastre pelo menos um serviço ativo para concluir a configuração.',
        })
      }
      const openDay = await WeeklyOpeningHour.query().where('isActive', true).first()
      if (!openDay) {
        return response.conflict({
          message: 'Defina pelo menos um dia de atendimento para concluir a configuração.',
        })
      }
      user.setupCompletedAt = DateTime.utc()
      await user.save()
    }

    return response.json(adminSessionPayload(user))
  }
}
