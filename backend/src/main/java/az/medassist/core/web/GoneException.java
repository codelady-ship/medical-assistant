package az.medassist.core.web;

/** 410: the thing existed but can no longer be used (e.g. an expired or revoked prescription QR). */
public class GoneException extends RuntimeException {
    public GoneException(String message) { super(message); }
}
