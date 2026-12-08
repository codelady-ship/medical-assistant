package az.medassist.core.web;

/** Rate limit reached (e.g. FIN lookups), so identifiers cannot be enumerated. */
public class TooManyRequestsException extends RuntimeException {
    public TooManyRequestsException(String message) { super(message, null, false, false); }
}
