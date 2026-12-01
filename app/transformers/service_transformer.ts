import type Service from '#models/service'
import { BaseTransformer } from '@adonisjs/core/transformers'

export default class ServiceTransformer extends BaseTransformer<Service> {
  toObject() {
    const service = this.pick(this.resource, [
      'id',
      'name',
      'description',
      'priceCents',
      'durationMinutes',
      'isActive',
      'createdAt',
      'updatedAt',
    ])
    return { ...service, icon: this.resource.icon ?? null }
  }
}
