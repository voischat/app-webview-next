type Field = '' | 'ok'

type FieldData = { name: Field; content: Field }
let data: FieldData = { name: '', content: '' }
let nameErr = false
let contentErr = false
let submitError: '' | 'srv' = ''
let jobs: { kind: 'v' | 'f-name' | 'f-content'; seq: number; dname: Field; dcontent: Field }[] = []
let callSeq = 0
let lastKind: 'none' | 'v' | 'f-name' | 'f-content' = 'none'
let lastName: Field = ''
let lastContent: Field = ''
let lastSeq = 0
let submitSet = false

/** @constraint */
export const bounded = () => callSeq <= 3

export const startValidate = () => {
  submitError = ''
  submitSet = false
  callSeq += 1
  jobs = [...jobs, { kind: 'v', seq: callSeq, dname: data.name, dcontent: data.content }]
}

export const startValidateField = (path: 'name' | 'content') => {
  callSeq += 1
  jobs = [
    ...jobs,
    {
      kind: path === 'name' ? 'f-name' : 'f-content',
      seq: callSeq,
      dname: data.name,
      dcontent: data.content,
    },
  ]
}

export const completeJob = () => {
  const job = jobs[jobs.length - 1]
  if (job === undefined) return
  jobs = jobs.slice(0, jobs.length - 1)
  lastKind = job.kind
  lastName = job.dname
  lastContent = job.dcontent
  lastSeq = job.seq
  if (job.kind === 'v') {
    nameErr = job.dname === ''
    contentErr = job.dcontent === ''
  } else if (job.kind === 'f-name') {
    nameErr = job.dname === ''
  } else {
    contentErr = job.dcontent === ''
  }
}

export const editData = (field: 'name' | 'content', value: Field) => {
  if (field === 'name') data = { name: value, content: data.content }
  else data = { name: data.name, content: value }
}

export const setSubmitError = () => {
  submitError = 'srv'
  submitSet = true
}

export const resetErrors = () => {
  nameErr = false
  contentErr = false
  submitError = ''
  submitSet = false
  lastKind = 'none'
}

export const errorsMatchLastCall = () => {
  if (lastKind === 'none') return true
  if (lastKind === 'v') return nameErr === (lastName === '') && contentErr === (lastContent === '')
  if (lastKind === 'f-name') return nameErr === (lastName === '')
  return contentErr === (lastContent === '')
}

export const submitErrorBookkeeping = () => (submitError !== '') === submitSet

export const lastCompletedIsLatestStarted = () => jobs.length > 0 || lastSeq === callSeq
