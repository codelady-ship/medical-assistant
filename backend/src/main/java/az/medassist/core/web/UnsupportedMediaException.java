package az.medassist.core.web;

/** 415: the upload is in a format this service does not accept (e.g. a DICOM transfer syntax other than Explicit VR LE). */
public class UnsupportedMediaException extends RuntimeException {
    public UnsupportedMediaException(String message) { super(message, null, false, false); }
}
