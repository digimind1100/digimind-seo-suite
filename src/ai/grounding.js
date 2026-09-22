const CAUSAL_OR_FORECAST_PATTERN = /\b(caused|will increase|will improve|guaranteed|forecast|predicts?|probability|confidence\s*[:=]?\s*\d+%|\d+%\s*confidence|traffic probability|ranking probability|revenue probability)\b/i;

export class AiStructuredOutputValidator {
  validate(output) {
    if (!output || typeof output !== 'object' || Array.isArray(output)) throw new Error('ai_invalid_structured_output');
    for (const field of ['summary', 'observations', 'inferences', 'recommendations', 'unknowns', 'conflicts']) {
      if (!(field in output)) throw new Error(`ai_invalid_structured_output: missing ${field}`);
    }
    for (const field of ['observations', 'inferences', 'recommendations', 'unknowns', 'conflicts']) {
      if (!Array.isArray(output[field])) throw new Error(`ai_invalid_structured_output: ${field}`);
    }
    if (this.hasUnsafeClaim(output)) throw new Error('ai_policy_violation: causal_or_fake_confidence_claim');
    return true;
  }
  hasUnsafeClaim(output) {
    return ['summary', 'observations', 'inferences', 'recommendations'].some((field) => {
      const value = output[field];
      const text = Array.isArray(value) ? value.map((item) => item.text || item).join(' ') : String(value || '');
      return CAUSAL_OR_FORECAST_PATTERN.test(text);
    });
  }
}

export class AiGroundingValidationService {
  validate(output, contextPackage) {
    const supplied = new Map((contextPackage.evidenceReferences || []).map((item) => [item.referenceId, item]));
    const invalidReferences = new Set();
    const unsupportedObservations = [];
    const ungrounded = [];
    const checkRefs = (item = {}) => {
      const refs = Array.isArray(item.evidenceReferenceIds) ? item.evidenceReferenceIds : [];
      for (const referenceId of refs) {
        const reference = supplied.get(referenceId);
        if (!reference || reference.organizationId !== contextPackage.organizationId || reference.projectId !== contextPackage.projectId) invalidReferences.add(referenceId);
      }
      return refs;
    };
    for (const observation of output.observations || []) {
      const refs = checkRefs(observation);
      if (refs.length === 0) unsupportedObservations.push(observation);
      if (observation.type && observation.type !== 'observation') ungrounded.push(observation);
    }
    for (const inference of output.inferences || []) {
      checkRefs(inference);
      if (inference.type && inference.type !== 'inference') ungrounded.push(inference);
    }
    for (const recommendation of output.recommendations || []) {
      checkRefs(recommendation);
      if (recommendation.type && recommendation.type !== 'recommendation') ungrounded.push(recommendation);
    }
    const conflictsVisible = (contextPackage.conflicts || []).length === 0 || (output.conflicts || []).length > 0;
    let status = 'grounded';
    if ((contextPackage.evidenceReferences || []).length === 0) status = 'insufficient_context';
    else if (invalidReferences.size > 0) status = 'invalid_references';
    else if (unsupportedObservations.length > 0 || ungrounded.length > 0 || !conflictsVisible) status = 'partially_grounded';
    return {
      status,
      invalidReferences: [...invalidReferences],
      unsupportedObservations,
      labelViolations: ungrounded,
      conflictsVisible
    };
  }
}
